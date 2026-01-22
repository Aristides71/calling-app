const API_URL = '/api';

document.addEventListener('DOMContentLoaded', () => {
    loadNumbers();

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
                loadNumbers();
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
            const tr = document.createElement('tr');
            const date = new Date(num.reported_at).toLocaleDateString('pt-BR');
            tr.innerHTML = `
                <td>${num.phone_number}</td>
                <td>${num.category || '-'}</td>
                <td>${num.reports_count}</td>
                <td>${date}</td>
            `;
            tbody.appendChild(tr);
        });
    } catch (err) {
        console.error('Erro ao carregar lista:', err);
    }
}
