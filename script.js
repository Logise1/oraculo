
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

// Determine if we are on the Viewer page or Landing page
const isViewer = window.location.pathname.includes('viewer.html');
const urlParams = new URLSearchParams(window.location.search);
const targetDate = urlParams.get('date');

// State
let todayStr = moment().format('YYYY-MM-DD');
let todayEditionData = null;

// Initialization
document.addEventListener('DOMContentLoaded', async () => {
    if (isViewer) {
        await initViewer();
    } else {
        await initLanding();
    }
});

// --- LANDING PAGE LOGIC ---
async function initLanding() {
    const dateDisplay = document.getElementById('today-date');
    const statusText = document.getElementById('status-text');
    const statusDot = document.getElementById('status-indicator');
    const downloadBtn = document.getElementById('download-btn'); // Now "Read" button
    const historyList = document.getElementById('history-list');

    if (!dateDisplay) return; // Safety check

    dateDisplay.textContent = moment().locale('es').format('LL');

    // Check Firebase for today's edition
    await checkTodayEdition(statusText, statusDot, downloadBtn);
    await loadHistory(historyList);

    downloadBtn.addEventListener('click', handleMainAction);
}

async function checkTodayEdition(statusText, statusDot, downloadBtn) {
    try {
        statusText.textContent = "Consultando hemeroteca...";
        const response = await fetch(`${FIREBASE_URL}editions/${todayStr}.json`);
        const data = await response.json();

        if (data) {
            todayEditionData = data;
            statusDot.className = "status-dot ready";
            statusText.textContent = "Edición de hoy disponible";
            downloadBtn.innerHTML = '<span class="btn-text">Leer Edición de Hoy</span><span class="btn-icon">👁️</span>';
        } else {
            todayEditionData = null;
            statusDot.className = "status-dot";
            statusText.textContent = "Edición de hoy aún no escrita";
            downloadBtn.innerHTML = '<span class="btn-text">Generar y Leer</span><span class="btn-icon">✨</span>';
        }
    } catch (error) {
        console.error("Error checking firebase:", error);
        statusText.textContent = "Error de conexión";
    }
}

async function loadHistory(historyList) {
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
            if (date === todayStr) return; // Skip today

            const item = document.createElement('div');
            item.className = 'history-item';
            item.innerHTML = `
                <div class="history-date">${moment(date).locale('es').format('LL')}</div>
                <div class="history-meta">Click para leer</div>
            `;
            item.addEventListener('click', () => openViewer(date));
            historyList.appendChild(item);
        });
    } catch (error) {
        console.error("Error loading history:", error);
    }
}

async function handleMainAction() {
    if (todayEditionData) {
        openViewer(todayStr);
    } else {
        await generateNewspaper();
    }
}

function openViewer(date) {
    window.location.href = `viewer.html?date=${date}`;
}

// --- VIEWER PAGE LOGIC ---
async function initViewer() {
    const paperContainer = document.getElementById('paper-content');

    if (!targetDate) {
        paperContainer.innerHTML = "<p>Error: No se especificó una fecha.</p>";
        return;
    }

    try {
        // Fetch data for the specific date
        const response = await fetch(`${FIREBASE_URL}editions/${targetDate}.json`);
        const data = await response.json();

        if (data) {
            // Render the newspaper inside the container
            const htmlContent = constructNewspaperHTML(data, targetDate);
            paperContainer.innerHTML = htmlContent;
            document.title = `El Oráculo Digital - ${moment(targetDate).locale('es').format('LL')}`;
        } else {
            paperContainer.innerHTML = "<p>No se encontró la edición solicitada.</p>";
        }
    } catch (e) {
        console.error(e);
        paperContainer.innerHTML = "<p>Error al cargar la edición.</p>";
    }
}


// --- GENERATION LOGIC ---

function updateProgress(percent, message) {
    const loadingContainer = document.getElementById('loading-bar-container');
    const loadingProgress = document.getElementById('loading-progress');
    const loadingMessage = document.getElementById('loading-message');

    if (loadingContainer) {
        loadingContainer.classList.remove('hidden');
        loadingProgress.style.width = `${percent}%`;
        if (message) loadingMessage.textContent = message;
    }
}

async function generateNewspaper() {
    const downloadBtn = document.getElementById('download-btn');
    const statusDot = document.getElementById('status-indicator');

    downloadBtn.disabled = true;
    statusDot.className = "status-dot generating";

    try {
        updateProgress(10, "Escaneando el mundo (RSS feeds)...");
        const newsItems = await fetchAllRSS();

        if (newsItems.length === 0) throw new Error("No se pudieron obtener noticias.");

        updateProgress(40, "El Oráculo está meditando (Generando contenido con IA)...");
        const newspaperData = await callMistralAI(newsItems);

        updateProgress(90, "Guardando en los archivos eternos...");
        await saveToFirebase(newspaperData);

        updateProgress(100, "Abriendo edición...");

        // Wait a moment then open viewer
        setTimeout(() => {
            openViewer(todayStr);
        }, 1000);

    } catch (error) {
        console.error(error);
        alert("Error durante la generación: " + error.message);
        downloadBtn.disabled = false;
        document.getElementById('loading-bar-container')?.classList.add('hidden');
    }
}

async function fetchAllRSS() {
    let allNews = [];
    for (const source of RSS_FEEDS) {
        try {
            const res = await fetch(`${CORS_PROXY}${encodeURIComponent(source.url)}`);
            const text = await res.text();

            const parser = new DOMParser();
            const xml = parser.parseFromString(text, "text/xml");
            const items = xml.querySelectorAll("item");

            items.forEach((item, index) => {
                if (index > 5) return;
                const title = item.querySelector("title")?.textContent || "";
                const description = item.querySelector("description")?.textContent || "";
                allNews.push({
                    source: source.name,
                    title: title,
                    summary: description.replace(/<[^>]*>/g, '').substring(0, 300),
                    date: "Reciente"
                });
            });
        } catch (e) { console.warn(`Failed to fetch ${source.name}`, e); }
    }
    return allNews;
}

async function callMistralAI(newsItems) {
    const newsText = newsItems.map(n => `- [${n.source}] ${n.title}: ${n.summary}`).join("\n").substring(0, 20000);
    const todayDate = moment().locale('es').format('LL');
    const tomorrowDate = moment().add(1, 'days').locale('es').format('LL');

    const prompt = `
    Eres el Editor Jefe y el Periodista Principal de "El Oráculo Digital". 
    FECHA DE HOY: ${todayDate}
    
    Instrucciones:
    - Crea una edición de periódico antigua y prestigiosa.
    - 3-4 párrafos por artículo, estilo detallado y narrativo.
    
    Estructura JSON:
    {
        "pages": [
            {
                "id": "page1",
                "title": "PORTADA",
                "layout": "front_page",
                "lead_story": { "headline": "Titular", "date": "${tomorrowDate}", "content": "<p>...</p>" },
                "side_stories": [ { "headline": "...", "content": "..." } ]
            },
            {
                "id": "page2", 
                "title": "Mundo", 
                "layout": "standard", 
                "articles": [ { "headline": "...", "content": "<p>...</p>" } ] 
            }
        ]
    }
    NOTICIAS: ${newsText}`;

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
    return JSON.parse(data.choices[0].message.content);
}

async function saveToFirebase(data) {
    await fetch(`${FIREBASE_URL}editions/${todayStr}.json`, {
        method: 'PUT',
        body: JSON.stringify(data)
    });
}

// --- HTML CONSTRUCTION ---
function constructNewspaperHTML(data, dateStr) {
    const prettyDate = moment(dateStr).locale('es').format('LL');
    let pagesHtml = '';

    data.pages.forEach((page, index) => {
        const pageNum = index + 1;
        let contentHtml = '';

        if (page.layout === 'front_page') {
            let sidesHtml = '';
            if (page.side_stories) {
                page.side_stories.forEach(story => {
                    sidesHtml += `
                        <div class="side-story" style="flex:1; background:#f0eee5; padding:20px; border-top:4px solid var(--ink-color);">
                            <h3 class="side-headline" style="font-family:'Playfair Display'; margin-bottom:12px;">${story.headline}</h3>
                            <div style="font-size:0.95rem; text-align:justify;">${story.content}</div>
                        </div>`;
                });
            }
            contentHtml = `
                <div class="lead-story" style="border-bottom:2px solid black; margin-bottom:25px; padding-bottom:20px;">
                    <div class="lead-meta" style="color:var(--accent-color); font-weight:bold; text-transform:uppercase;">${page.lead_story.date}</div>
                    <div class="lead-headline" style="font-family:'Playfair Display'; font-size:3.5rem; line-height:1; font-weight:900; margin:15px 0;">${page.lead_story.headline}</div>
                    <div class="lead-body" style="column-count:2; column-gap:30px; text-align:justify; font-size:1.1rem;">${page.lead_story.content}</div>
                </div>
                <div class="side-stories-container" style="display:flex; gap:30px;">${sidesHtml}</div>
            `;
        } else {
            page.articles?.forEach(article => {
                contentHtml += `
                    <div class="article" style="margin-bottom:40px; border-bottom:1px solid #ddd; padding-bottom:20px;">
                        <h3 class="article-headline" style="font-family:'Playfair Display'; font-size:2rem; margin-bottom:10px;">${article.headline}</h3>
                        <div style="font-size:1.05rem; line-height:1.6;">${article.content}</div>
                    </div>`;
            });
        }

        pagesHtml += `
        <div class="page" style="width:210mm; min-height:297mm; background:#fcfbf4; padding:50px; margin:0 auto 50px auto; box-shadow:0 0 15px rgba(0,0,0,0.1); box-sizing:border-box;">
            <header style="text-align:center; border-bottom:3px double #111; margin-bottom:25px; padding-bottom:15px;">
                <h1 style="font-family:'Chomsky', 'Playfair Display'; font-size:3rem; margin:0;">El Oráculo Digital</h1>
                <div style="display:flex; justify-content:space-between; border-top:1px solid #111; border-bottom:1px solid #111; padding:5px 0; margin-top:10px; font-size:0.8rem; text-transform:uppercase;">
                    <span>${page.title}</span>
                    <span>${prettyDate}</span>
                    <span>Pág. ${pageNum}</span>
                </div>
            </header>
            <div class="main-content" style="${page.layout === 'front_page' ? '' : 'column-count:2; column-gap:30px;'}">
                ${contentHtml}
            </div>
             <footer style="text-align:center; border-top:1px solid #111; padding-top:10px; margin-top:30px; font-size:0.7rem; text-transform:uppercase;">
                El Oráculo Digital • Edición ${dateStr}
            </footer>
        </div>`;
    });
    return pagesHtml;
}
