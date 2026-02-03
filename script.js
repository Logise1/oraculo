
// Configuration
const FIREBASE_URL = "https://chatpro-23332-default-rtdb.asia-southeast1.firebasedatabase.app/";
const MISTRAL_API_KEY = "evxly62Xv91b752fbnHA2I3HD988C5RT"; // Stored locally as per setup
const CORS_PROXY = "https://api.codetabs.com/v1/proxy/?quest=";

const RSS_FEEDS = [
    { name: "El País", url: "https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada" },
    { name: "BBC World", url: "http://feeds.bbci.co.uk/news/world/rss.xml" },
    { name: "Wired", url: "https://www.wired.com/feed/rss" },
    { name: "The Guardian", url: "https://www.theguardian.com/world/rss" },
    { name: "Reuters World", url: "https://www.reutersagency.com/feed/?best-topics=world&post_type=best" }
];

// Elements
const dateDisplay = document.getElementById('today-date');
const statusText = document.getElementById('status-text');
const statusDot = document.getElementById('status-indicator');
const downloadBtn = document.getElementById('download-btn');
const historyList = document.getElementById('history-list');
const loadingContainer = document.getElementById('loading-bar-container');
const loadingProgress = document.getElementById('loading-progress');
const loadingMessage = document.getElementById('loading-message');

// State
let todayStr = moment().format('YYYY-MM-DD');
let todayEditionData = null; // Will define if we have data

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    dateDisplay.textContent = moment().locale('es').format('LL');

    // Check Firebase for today's edition
    await checkTodayEdition();
    await loadHistory();

    downloadBtn.addEventListener('click', handleDownloadAction);
});

async function checkTodayEdition() {
    try {
        statusText.textContent = "Verificando base de datos...";
        const response = await fetch(`${FIREBASE_URL}editions/${todayStr}.json`);
        const data = await response.json();

        if (data) {
            todayEditionData = data;
            statusDot.className = "status-dot ready";
            statusText.textContent = "Edición de hoy lista para descargar";
            downloadBtn.innerHTML = '<span class="btn-text">Descargar Ahora</span><span class="btn-icon">↓</span>';
        } else {
            todayEditionData = null;
            statusDot.className = "status-dot";
            statusText.textContent = "Edición de hoy aún no generada";
            downloadBtn.innerHTML = '<span class="btn-text">Generar y Descargar</span><span class="btn-icon">✨</span>';
        }
    } catch (error) {
        console.error("Error checking firebase:", error);
        statusText.textContent = "Error de conexión";
    }
}

async function loadHistory() {
    try {
        const response = await fetch(`${FIREBASE_URL}editions.json?shallow=true`);
        const data = await response.json();

        historyList.innerHTML = '';

        if (!data) {
            historyList.innerHTML = '<p style="opacity:0.5;">No hay ediciones anteriores.</p>';
            return;
        }

        const dates = Object.keys(data).sort().reverse();

        dates.forEach(date => {
            if (date === todayStr) return; // Skip today in history

            const item = document.createElement('div');
            item.className = 'history-item';
            item.dataset.date = date; // Store date for click handler
            item.innerHTML = `
                <div class="history-date">${moment(date).locale('es').format('LL')}</div>
                <div class="history-meta">Click para descargar</div>
            `;
            item.addEventListener('click', () => downloadEdition(date));
            historyList.appendChild(item);
        });
    } catch (error) {
        console.error("Error loading history:", error);
    }
}

async function handleDownloadAction() {
    if (todayEditionData) {
        // Just download
        generateAndDownloadHTML(todayEditionData);
    } else {
        // Generate then download
        await generateNewspaper();
    }
}

async function downloadEdition(date) {
    // Fetch specific edition data
    try {
        const response = await fetch(`${FIREBASE_URL}editions/${date}.json`);
        const data = await response.json();
        if (data) {
            generateAndDownloadHTML(data);
        } else {
            alert("Error: No se encontraron datos para esta fecha.");
        }
    } catch (e) {
        alert("Error descargando la edición.");
    }
}

// --- GENERATION LOGIC ---

function updateProgress(percent, message) {
    loadingContainer.classList.remove('hidden');
    loadingProgress.style.width = `${percent}%`;
    if (message) loadingMessage.textContent = message;
}

async function generateNewspaper() {
    downloadBtn.disabled = true;
    statusDot.className = "status-dot generating";

    try {
        // 1. Fetch RSS feeds
        updateProgress(10, "Escaneando el mundo (RSS feeds)...");
        const newsItems = await fetchAllRSS();
        console.log("Noticias obtenidas:", newsItems.length);

        if (newsItems.length === 0) {
            throw new Error("No se pudieron obtener noticias.");
        }

        // 2. Mistral AI Generation
        updateProgress(40, "El Oráculo está meditando (Generando contenido con IA)...");
        const newspaperData = await callMistralAI(newsItems);

        // 3. Save to Firebase
        updateProgress(90, "Guardando en los archivos eternos...");
        await saveToFirebase(newspaperData);

        // 4. Download
        updateProgress(100, "Finalizando...");
        todayEditionData = newspaperData;
        generateAndDownloadHTML(newspaperData);

        // Update UI
        await checkTodayEdition();
        await loadHistory();
        loadingContainer.classList.add('hidden');
        downloadBtn.disabled = false;

    } catch (error) {
        console.error(error);
        alert("Error durante la generación: " + error.message);
        downloadBtn.disabled = false;
        loadingContainer.classList.add('hidden');
        statusText.textContent = "Error en generación";
    }
}

async function fetchAllRSS() {
    let allNews = [];
    const cutoffDate = new moment().subtract(2, 'days'); // Last 2 days

    for (const source of RSS_FEEDS) {
        try {
            const res = await fetch(`${CORS_PROXY}${encodeURIComponent(source.url)}`);
            const text = await res.text();

            // Parse XML
            const parser = new DOMParser();
            const xml = parser.parseFromString(text, "text/xml");
            const items = xml.querySelectorAll("item");

            items.forEach((item, index) => {
                if (index > 5) return; // Limit items per feed

                const title = item.querySelector("title")?.textContent || "";
                const description = item.querySelector("description")?.textContent || "";
                const pubDate = item.querySelector("pubDate")?.textContent;

                // Simple date check (optional, skipping for speed/robustness)
                allNews.push({
                    source: source.name,
                    title: title,
                    summary: description.replace(/<[^>]*>/g, '').substring(0, 300), // Strip HTML
                    date: pubDate || "Reciente"
                });
            });

        } catch (e) {
            console.warn(`Failed to fetch ${source.name}`, e);
        }
    }
    return allNews;
}

async function callMistralAI(newsItems) {
    // Construct prompt
    const newsText = newsItems.map(n => `- [${n.source}] ${n.title}: ${n.summary}`).join("\n").substring(0, 20000); // Limit context

    const todayDate = moment().locale('es').format('LL');
    const tomorrowDate = moment().add(1, 'days').locale('es').format('LL');

    const prompt = `
    Eres el Editor Jefe y el Periodista Principal de "El Oráculo Digital". 
    Tu misión es crear una EDICIÓN DE LUJO con ARTÍCULOS DETALLADOS y PROFUNDOS.
    
    FECHA DE HOY: ${todayDate}

    Instrucciones:
    - Escribe 3-4 párrafos por artículo.
    - Estilo serio, analítico y futurista.
    - Inventa citas de expertos para dar verosimilitud.

    Estructura JSON requerida:
    {
        "pages": [
            {
                "id": "page1",
                "title": "PORTADA",
                "layout": "front_page",
                "lead_story": {
                    "headline": "Titular Impactante",
                    "date": "${tomorrowDate}",
                    "content": "<p>Párrafo 1...</p><p>Párrafo 2...</p>"
                },
                "side_stories": [
                    { "headline": "Historia Lateral 1", "content": "Resumen..." },
                    { "headline": "Historia Lateral 2", "content": "Resumen..." }
                ]
            },
            {
                "id": "page2",
                "title": "Geopolítica y Economía",
                "layout": "standard",
                "articles": [
                    { "headline": "Noticia Económica", "date": "Esta Semana", "content": "<p>...</p>" },
                    { "headline": "Conflicto Global", "content": "<p>...</p>" }
                ]
            },
           {
                "id": "page3",
                "title": "Sociedad y Tecnología",
                "layout": "standard",
                "articles": [
                    { "headline": "Avance Tech", "content": "<p>...</p>" },
                    { "headline": "Tendencia Social", "content": "<p>...</p>" }
                ]
            }
        ]
    }

    NOTICIAS BASE:
    ${newsText}
    `;

    const response = await fetch("https://api.mistral.ai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${MISTRAL_API_KEY}`
        },
        body: JSON.stringify({
            model: "mistral-medium-latest",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" }
        })
    });

    const data = await response.json();
    const content = data.choices[0].message.content;
    return JSON.parse(content);
}

async function saveToFirebase(data) {
    await fetch(`${FIREBASE_URL}editions/${todayStr}.json`, {
        method: 'PUT',
        body: JSON.stringify(data)
    });
}

// --- HTML GENERATION (The "Magistral" Part) ---
function generateAndDownloadHTML(data) {
    const todayPretty = moment().locale('es').format('LL');

    // Check if data has pages, if not, it might be the raw object wrapped differently
    // Adjust logic as needed. Assuming strict schema adherence by Mistral.

    // We construct the HTML string manually, mimicking the Python Jinja2 template
    let pagesHtml = '';

    data.pages.forEach((page, index) => {
        const pageNum = index + 1;
        let contentHtml = '';

        if (page.layout === 'front_page') {
            let sidesHtml = '';
            if (page.side_stories) {
                page.side_stories.forEach(story => {
                    sidesHtml += `
                        <div class="side-story">
                            <h3 class="side-headline">${story.headline}</h3>
                            <div style="font-size: 0.95rem; line-height: 1.5; text-align: justify;">${story.content}</div>
                        </div>`;
                });
            }

            contentHtml = `
                <div class="lead-story">
                    <div class="lead-meta">${page.lead_story.date}</div>
                    <div class="lead-headline">${page.lead_story.headline}</div>
                    <div class="lead-body">${page.lead_story.content}</div>
                </div>
                <div class="side-stories-container" style="display:flex; gap:30px;">
                    ${sidesHtml}
                </div>
            `;
        } else {
            // Standard article layout
            if (page.articles) {
                page.articles.forEach(article => {
                    contentHtml += `
                        <div class="article">
                            ${article.date ? `<span class="article-date">${article.date}</span>` : ''}
                            <h3 class="article-headline">${article.headline}</h3>
                            <div style="font-size: 1.05rem; line-height: 1.6;">${article.content}</div>
                        </div>
                    `;
                });
            }
        }

        let headerHtml = '';
        if (pageNum === 1) {
            headerHtml = `
            <header>
                <div class="meta">
                    <span>Edición Diaria</span>
                    <span>${todayPretty}</span>
                    <span>2.00 €</span>
                </div>
                <h1 class="masthead">El Oráculo Digital</h1>
                <div class="meta">
                    <span>Proyecciones Globales</span>
                    <span>Internacional • Economía • Futuro</span>
                    <span>No. ${2024 + pageNum}</span>
                </div>
            </header>`;
        } else {
            headerHtml = `
            <header style="border-bottom: 2px solid #ccc; padding-bottom: 5px; margin-bottom: 30px;">
                <div style="display: flex; align-items: baseline; justify-content: space-between;">
                    <h2 class="section-heading">${page.title}</h2>
                    <span style="font-family:'Playfair Display'; font-size: 1.5rem; font-style:italic;">El Oráculo Digital</span>
                </div>
            </header>`;
        }

        pagesHtml += `
        <div class="page" id="${page.id}">
            <div class="page-label" style="position: absolute; top: 10px; right: 20px; font-size: 0.8rem; color: #888;">PÁGINA ${pageNum} • EL ORÁCULO</div>
            ${headerHtml}
            <div class="main-content" style="${page.layout === 'front_page' ? 'column-count: 1;' : ''}">
                ${contentHtml}
            </div>
            <footer class="page-footer">
                El Oráculo Digital • Inteligencia Artificial Aplicada • Página ${pageNum}
            </footer>
        </div>
        `;
    });

    const fullHtml = `
    <!DOCTYPE html>
    <html lang="es">
    <head>
        <meta charset="UTF-8">
        <title>El Oráculo Digital - ${todayPretty}</title>
         <link href="https://fonts.googleapis.com/css2?family=Chomsky&family=Playfair+Display:ital,wght@0,400;0,700;0,900;1,400&family=Lora:ital,wght@0,400;0,700;1,400&family=Roboto+Condensed:wght@400;700&display=swap" rel="stylesheet">
        <style>
            :root { --paper-color: #fcfbf4; --ink-color: #111; --accent-color: #8b0000; }
            body { font-family: 'Lora', serif; background-color: #2e2e2e; color: var(--ink-color); margin: 0; padding: 40px 0; }
            .page { width: 210mm; min-height: 297mm; margin: 0 auto 50px auto; background: var(--paper-color); box-shadow: 0 0 25px rgba(0,0,0,0.6); padding: 50px; box-sizing: border-box; position: relative; display: flex; flex-direction: column; }
            p { margin-bottom: 1em; line-height: 1.6; font-size: 1.05rem; text-align: justify; text-justify: inter-word; }
            header { text-align: center; border-bottom: 3px double var(--ink-color); padding-bottom: 15px; margin-bottom: 25px; }
            h1.masthead { font-family: 'Playfair Display', serif; font-size: 60px; text-transform: uppercase; margin: 0; letter-spacing: -0.5px; line-height: 1; font-weight: 900; }
            .meta { display: flex; justify-content: space-between; border-top: 2px solid var(--ink-color); border-bottom: 1px solid var(--ink-color); padding: 8px 0; margin-top: 15px; font-family: 'Roboto Condensed', sans-serif; font-weight: 700; text-transform: uppercase; font-size: 0.85rem; letter-spacing: 1px; }
            h2.section-heading { background: var(--ink-color); color: var(--paper-color); padding: 8px 15px; text-transform: uppercase; font-family: 'Roboto Condensed', sans-serif; font-size: 1.4rem; letter-spacing: 2px; margin-top: 0; display: inline-block; }
            .main-content { flex-grow: 1; column-count: 2; column-gap: 40px; column-rule: 1px solid #ddd; }
            .lead-story { border-bottom: 2px solid var(--ink-color); margin-bottom: 25px; padding-bottom: 20px; }
            .lead-headline { font-family: 'Playfair Display', serif; font-size: 4rem; font-weight: 900; line-height: 1.05; margin: 15px 0; letter-spacing: -1px; text-align: left; }
            .lead-meta { font-family: 'Roboto Condensed', sans-serif; font-size: 1rem; color: var(--accent-color); font-weight: bold; margin-bottom: 15px; text-transform: uppercase; letter-spacing: 1px; }
            .lead-body { font-size: 1.15rem; line-height: 1.55; columns: 2; column-gap: 40px; text-align: justify; }
            .side-stories-container { display: flex; gap: 30px; }
            .side-story { flex: 1; background: #f0eee5; padding: 20px; border-top: 4px solid var(--ink-color); }
            .side-headline { font-family: 'Playfair Display', serif; font-size: 1.6rem; margin: 0 0 12px 0; font-weight: 700; line-height: 1.2; }
            .article { break-inside: avoid; margin-bottom: 40px; padding-bottom: 20px; border-bottom: 1px solid #ddd; }
            .article-headline { font-family: 'Playfair Display', serif; font-size: 2.2rem; margin: 0 0 15px 0; line-height: 1.1; font-weight: 700; letter-spacing: -0.5px; }
            .article-date { font-family: 'Roboto Condensed', sans-serif; font-size: 0.85rem; text-transform: uppercase; color: #555; margin-bottom: 8px; display: block; border-left: 3px solid var(--accent-color); padding-left: 8px; }
            footer.page-footer { text-align: center; border-top: 1px solid var(--ink-color); padding-top: 15px; font-family: 'Roboto Condensed', sans-serif; font-size: 0.8rem; margin-top: auto; text-transform: uppercase; letter-spacing: 2px; }
            @media print { body { background: none; padding: 0; } .page { box-shadow: none; margin: 0; width: 100%; page-break-after: always; min-height: 100vh; } }
        </style>
    </head>
    <body>
        ${pagesHtml}
    </body>
    </html>
    `;

    // Download Logic
    const blob = new Blob([fullHtml], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Periodico_Oraculo_${todayStr}.html`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}
