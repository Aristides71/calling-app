const API_URL = '/api';
const socket = io();

document.addEventListener('DOMContentLoaded', () => {
    loadNumbers();

    // Socket.io Realtime Updates
    socket.on('new_report', (data) => {
        // Option 1: Reload all (simplest consistency)
        // loadNumbers(); 
        
        // Option 2: Prepend to table (more efficient, better UX)
        addNewRow(data);
        
        // Visual feedback
        showToast(`Novo número denunciado: ${data.phone_number}`);
    });

    // Share Button Logic
    const shareBtn = document.getElementById('share-app-btn');
    if (navigator.share) {
        shareBtn.classList.remove('hidden');
        shareBtn.addEventListener('click', () => {
            navigator.share({
                title: 'Bloqueador Comunitário',
                text: 'Consulte e denuncie números de spam neste app colaborativo!',
                url: window.location.href
            }).catch(console.error);
        });
    }

    // Toggle Instructions
    const toggleBtn = document.getElementById('toggle-instructions-btn');
    const instructionsDiv = document.getElementById('instructions');
    
    if (toggleBtn) {
        toggleBtn.addEventListener('click', () => {
            instructionsDiv.classList.toggle('hidden');
            // Smooth scroll to instructions if visible
            if (!instructionsDiv.classList.contains('hidden')) {
                instructionsDiv.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    }

    // Search
    document.getElementById('search-btn').addEventListener('click', async () => {
        const number = document.getElementById('search-input').value.trim();
        if (!number) return;

        try {
            const res = await fetch(`${API_URL}/check/${encodeURIComponent(number)}`);
            const data = await res.json();
            const resultDiv = document.getElementById('search-result');
            
            resultDiv.classList.remove('hidden', 'found', 'not-found');
            
            if (data.found) {
                resultDiv.classList.add('found');
                resultDiv.innerHTML = `
                    <strong>⚠️ NÚMERO ENCONTRADO!</strong><br>
                    Este número já foi denunciado ${data.data.reports_count} vezes.<br>
                    Categoria: ${data.data.category || 'Não informada'}<br>
                    Última descrição: ${data.data.description || 'Sem descrição'}
                `;
            } else {
                resultDiv.classList.add('not-found');
                resultDiv.innerHTML = `
                    <strong>✅ Número Limpo</strong><br>
                    Nenhuma denúncia encontrada para este número até o momento.
                `;
            }
            resultDiv.style.display = 'block';
        } catch (err) {
            console.error(err);
            alert('Erro ao buscar número.');
        }
    });

    // Report
    document.getElementById('report-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const phone = document.getElementById('phone').value.trim();
        const category = document.getElementById('category').value;
        const description = document.getElementById('description').value.trim();

        if (!phone) return;

        try {
            const res = await fetch(`${API_URL}/numbers`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone_number: phone, category, description })
            });
            
            if (res.ok) {
                alert('Denúncia registrada com sucesso!');
                document.getElementById('report-form').reset();
                // loadNumbers(); // Socket will handle update now!
            } else {
                const err = await res.json();
                alert('Erro: ' + err.error);
            }
        } catch (err) {
            console.error(err);
            alert('Erro ao enviar denúncia.');
        }
    });
});

async function loadNumbers() {
    try {
        const res = await fetch(`${API_URL}/numbers`);
        const json = await res.json();
        
        const tbody = document.querySelector('#numbers-table tbody');
        tbody.innerHTML = '';

        json.data.forEach(num => {
            const tr = createRow(num);
            tbody.appendChild(tr);
        });
    } catch (err) {
        console.error('Erro ao carregar lista:', err);
    }
}

function createRow(num) {
    const tr = document.createElement('tr');
    const date = new Date(num.reported_at).toLocaleDateString('pt-BR');
    
    // Highlight effect class if new
    if (num.isNew) tr.classList.add('new-row');

    tr.innerHTML = `
        <td>${num.phone_number}</td>
        <td>${num.category || '-'}</td>
        <td>${num.reports_count}</td>
        <td>${date}</td>
    `;
    return tr;
}

function addNewRow(data) {
    const tbody = document.querySelector('#numbers-table tbody');
    
    // Check if row exists (update count) or is new
    // Simple implementation: Just reload or prepend. 
    // If we want to be fancy, we find the row. But prepending is fine for "Activity Feed" style.
    
    // If ID exists in table, update it? 
    // Since our table is simple list, let's just prepend visual feedback.
    
    // Remove existing if any (to avoid duplicates if we want strictly unique list)
    // But simplest is:
    data.isNew = true;
    const tr = createRow(data);
    
    // Add animation class
    tr.style.animation = "highlight 2s ease";
    
    tbody.insertBefore(tr, tbody.firstChild);
}

function showToast(message) {
    // Simple custom toast
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.position = 'fixed';
    toast.style.bottom = '20px';
    toast.style.right = '20px';
    toast.style.background = '#333';
    toast.style.color = '#fff';
    toast.style.padding = '10px 20px';
    toast.style.borderRadius = '5px';
    toast.style.zIndex = '1000';
    toast.style.boxShadow = '0 2px 10px rgba(0,0,0,0.2)';
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, 3000);
}
