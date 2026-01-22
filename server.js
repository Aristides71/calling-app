const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database Setup
const db = new sqlite3.Database('./numbers.db', (err) => {
    if (err) {
        console.error('Erro ao conectar ao banco de dados:', err.message);
    } else {
        console.log('Conectado ao banco de dados SQLite.');
        createTable();
    }
});

function createTable() {
    db.run(`CREATE TABLE IF NOT EXISTS blocked_numbers (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        phone_number TEXT NOT NULL UNIQUE,
        description TEXT,
        category TEXT,
        reported_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        reports_count INTEGER DEFAULT 1
    )`);
}

// Routes

// List all numbers (with pagination ideally, but simple for now)
app.get('/api/numbers', (req, res) => {
    const sql = "SELECT * FROM blocked_numbers ORDER BY reported_at DESC";
    db.all(sql, [], (err, rows) => {
        if (err) {
            res.status(400).json({ "error": err.message });
            return;
        }
        res.json({
            "message": "success",
            "data": rows
        });
    });
});

// Search for a specific number
app.get('/api/check/:number', (req, res) => {
    const number = req.params.number;
    const sql = "SELECT * FROM blocked_numbers WHERE phone_number = ?";
    db.get(sql, [number], (err, row) => {
        if (err) {
            res.status(400).json({ "error": err.message });
            return;
        }
        if (row) {
            res.json({ "found": true, "data": row });
        } else {
            res.json({ "found": false });
        }
    });
});

// Add a new number
app.post('/api/numbers', (req, res) => {
    const { phone_number, description, category } = req.body;
    
    if (!phone_number) {
        res.status(400).json({ "error": "Número de telefone é obrigatório" });
        return;
    }

    // Check if exists first
    const checkSql = "SELECT * FROM blocked_numbers WHERE phone_number = ?";
    db.get(checkSql, [phone_number], (err, row) => {
        if (err) {
            res.status(400).json({ "error": err.message });
            return;
        }

        if (row) {
            // Update report count if already exists
            const updateSql = "UPDATE blocked_numbers SET reports_count = reports_count + 1, description = ? WHERE id = ?";
            // Append description if new one provided? For now just keep latest or concatenate? 
            // Let's just update the count and maybe update description if provided
            const newDesc = description ? (row.description + " | " + description) : row.description;
            
            db.run(updateSql, [newDesc, row.id], function(err) {
                if (err) {
                    res.status(400).json({ "error": err.message });
                    return;
                }
                res.json({
                    "message": "updated",
                    "data": { id: row.id, phone_number, reports_count: row.reports_count + 1 }
                });
            });
        } else {
            // Insert new
            const insertSql = "INSERT INTO blocked_numbers (phone_number, description, category) VALUES (?,?,?)";
            db.run(insertSql, [phone_number, description, category], function(err) {
                if (err) {
                    res.status(400).json({ "error": err.message });
                    return;
                }
                res.json({
                    "message": "created",
                    "data": { id: this.lastID, phone_number, description, category }
                });
            });
        }
    });
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`Servidor rodando na porta ${PORT}`);
});
