const express = require('express');
const cors = require('cors');
const path = require('path');
const { Pool } = require('pg');
const sqlite3 = require('sqlite3').verbose();
const http = require('http');
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database Abstraction
let db;
const isPostgres = !!process.env.DATABASE_URL;

if (isPostgres) {
    // Postgres Connection (Render)
    db = new Pool({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false }
    });
    console.log('Conectado ao banco de dados PostgreSQL.');
    createTablePostgres();
} else {
    // SQLite Connection (Local)
    db = new sqlite3.Database('./numbers.db', (err) => {
        if (err) console.error(err.message);
        else {
            console.log('Conectado ao banco de dados SQLite.');
            createTableSQLite();
        }
    });
}

function createTableSQLite() {
    db.run(`CREATE TABLE IF NOT EXISTS blocked_numbers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone_number TEXT NOT NULL UNIQUE,
        description TEXT,
        category TEXT,
        reported_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        reports_count INTEGER DEFAULT 1
    )`);
}

async function createTablePostgres() {
    try {
        await db.query(`CREATE TABLE IF NOT EXISTS blocked_numbers (
            id SERIAL PRIMARY KEY,
            phone_number TEXT NOT NULL UNIQUE,
            description TEXT,
            category TEXT,
            reported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            reports_count INTEGER DEFAULT 1
        )`);
    } catch (err) {
        console.error('Erro ao criar tabela PG:', err);
    }
}

// Helper for DB queries to unify API
async function queryDB(sql, params = []) {
    if (isPostgres) {
        // Convert params ? to $1, $2, etc.
        let paramIndex = 1;
        const pgSql = sql.replace(/\?/g, () => `$${paramIndex++}`);
        try {
            const res = await db.query(pgSql, params);
            return { rows: res.rows, row: res.rows[0], lastID: res.rows[0]?.id }; // Return structure
        } catch (err) {
            throw err;
        }
    } else {
        return new Promise((resolve, reject) => {
            if (sql.trim().toUpperCase().startsWith('SELECT')) {
                if (sql.includes('LIMIT 1') || sql.includes('WHERE phone_number = ?')) {
                     // For single row fetch emulation (simplification)
                     // Actually db.all works fine for all, but let's be consistent with usage
                     // If the query is meant to be a single fetch in the code below, we handle it there.
                     // But for generic 'queryDB', let's use db.all and return rows.
                     db.all(sql, params, (err, rows) => {
                         if (err) reject(err);
                         else resolve({ rows, row: rows[0] });
                     });
                } else {
                    db.all(sql, params, (err, rows) => {
                        if (err) reject(err);
                        else resolve({ rows });
                    });
                }
            } else {
                // INSERT, UPDATE
                db.run(sql, params, function(err) {
                    if (err) reject(err);
                    else resolve({ lastID: this.lastID, changes: this.changes });
                });
            }
        });
    }
}

// Socket.io Connection
io.on('connection', (socket) => {
    console.log('Um usuário conectou');
    socket.on('disconnect', () => {
        console.log('Usuário desconectou');
    });
});

// Routes

// List all numbers
app.get('/api/numbers', async (req, res) => {
    try {
        const result = await queryDB("SELECT * FROM blocked_numbers ORDER BY reported_at DESC");
        res.json({ "message": "success", "data": result.rows });
    } catch (err) {
        res.status(400).json({ "error": err.message });
    }
});

// Search for a specific number
app.get('/api/check/:number', async (req, res) => {
    try {
        const number = req.params.number;
        // Note: SQLite and PG handle '?' differently in my helper, but standard SQL is fine.
        // For PG I convert ? to $i in queryDB.
        const result = await queryDB("SELECT * FROM blocked_numbers WHERE phone_number = ?", [number]);
        
        if (result.row) {
            res.json({ "found": true, "data": result.row });
        } else {
            res.json({ "found": false });
        }
    } catch (err) {
        res.status(400).json({ "error": err.message });
    }
});

// Add a new number
app.post('/api/numbers', async (req, res) => {
    const { phone_number, description, category } = req.body;
    
    if (!phone_number) {
        res.status(400).json({ "error": "Número de telefone é obrigatório" });
        return;
    }

    try {
        const check = await queryDB("SELECT * FROM blocked_numbers WHERE phone_number = ?", [phone_number]);
        
        let responseData;

        if (check.row) {
            // Update
            const row = check.row;
            const newDesc = description ? (row.description + " | " + description) : row.description;
            await queryDB("UPDATE blocked_numbers SET reports_count = reports_count + 1, description = ? WHERE id = ?", [newDesc, row.id]);
            
            responseData = {
                "message": "updated",
                "data": { id: row.id, phone_number, reports_count: row.reports_count + 1, category: row.category, reported_at: row.reported_at }
            };
        } else {
            // Insert
            // For Postgres, we need RETURNING id to get the ID, SQLite uses this.lastID
            let insertSql = "INSERT INTO blocked_numbers (phone_number, description, category) VALUES (?,?,?)";
            if (isPostgres) insertSql += " RETURNING id";
            
            const result = await queryDB(insertSql, [phone_number, description, category]);
            
            // In PG result.rows[0].id is the ID. In SQLite result.lastID is the ID.
            const newId = isPostgres ? result.rows[0].id : result.lastID;

            responseData = {
                "message": "created",
                "data": { id: newId, phone_number, description, category, reports_count: 1, reported_at: new Date() }
            };
        }

        res.json(responseData);
        // Emit event to all connected clients
        io.emit('new_report', responseData.data);

    } catch (err) {
        res.status(400).json({ "error": err.message });
    }
});

// Export VCF (vCard) for contact blocking
app.get('/api/blocklist.vcf', async (req, res) => {
    try {
        const result = await queryDB("SELECT phone_number FROM blocked_numbers");
        
        let vcfContent = "BEGIN:VCARD\nVERSION:3.0\nFN:🚫 Bloqueador Comunitário\n";
        
        result.rows.forEach(row => {
            // Remove non-digits for cleaner vCard TEL
            const cleanNum = row.phone_number.replace(/\D/g, '');
            if (cleanNum) {
                vcfContent += `TEL;TYPE=CELL:${cleanNum}\n`;
            }
        });
        
        vcfContent += "END:VCARD";
        
        res.setHeader('Content-Type', 'text/vcard');
        res.setHeader('Content-Disposition', 'attachment; filename="blocklist.vcf"');
        res.send(vcfContent);
        
    } catch (err) {
        res.status(500).send("Erro ao gerar lista de bloqueio.");
    }
});

// Start server
server.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
