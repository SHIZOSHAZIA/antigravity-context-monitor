// Antigravity Context Monitor - Frontend Logic

const API_BASE = ""; // Local relative API requests
let activeConversationId = null;
let currentStepsCount = 0;
let lastStepContentHash = "";
let conversations = [];
let liveSyncInterval = null;

// DOM Elements
const conversationsContainer = document.getElementById("conversations-container");
const stepsContainer = document.getElementById("steps-container");
const searchInput = document.getElementById("search-input");
const btnRefreshList = document.getElementById("btn-refresh-list");
const btnRefreshChat = document.getElementById("btn-refresh-chat");
const activeChatTitle = document.getElementById("active-chat-title");
const activeChatMeta = document.getElementById("active-chat-meta");
const liveSyncCheckbox = document.getElementById("live-sync-checkbox");
const serverStatus = document.getElementById("server-status");
const serverStatusText = document.getElementById("server-status-text");
const statsContainer = document.getElementById("stats-container");
const statSteps = document.getElementById("stat-steps");
const statCommands = document.getElementById("stat-commands");

// --- Initialization ---
document.addEventListener("DOMContentLoaded", () => {
    loadConversations();
    setupEventListeners();
    startServerCheck();
    setupLiveSync();
});

function setupEventListeners() {
    btnRefreshList.addEventListener("click", loadConversations);
    btnRefreshChat.addEventListener("click", () => {
        if (activeConversationId) {
            loadConversationDetails(activeConversationId, true);
        }
    });
    
    searchInput.addEventListener("input", filterConversations);
    
    liveSyncCheckbox.addEventListener("change", setupLiveSync);
}

// --- Live Sync Management ---
function setupLiveSync() {
    if (liveSyncCheckbox.checked) {
        if (!liveSyncInterval) {
            liveSyncInterval = setInterval(() => {
                if (activeConversationId) {
                    loadConversationDetails(activeConversationId, false);
                }
            }, 1500);
        }
    } else {
        if (liveSyncInterval) {
            clearInterval(liveSyncInterval);
            liveSyncInterval = null;
        }
    }
}

// --- Server Status Checker ---
function startServerCheck() {
    setInterval(() => {
        fetch(`${API_BASE}/api/conversations`)
            .then(res => {
                if (res.ok) {
                    setConnectedStatus(true);
                } else {
                    setConnectedStatus(false);
                }
            })
            .catch(() => {
                setConnectedStatus(false);
            });
    }, 5000);
}

function setConnectedStatus(isConnected) {
    if (isConnected) {
        serverStatus.className = "status-indicator connected";
        serverStatusText.textContent = "Подключено к IDE";
    } else {
        serverStatus.className = "status-indicator disconnected";
        serverStatusText.textContent = "Потеряно подключение к серверу";
    }
}

// --- Fetch Data Functions ---
async function loadConversations() {
    try {
        setConnectedStatus(true);
        const res = await fetch(`${API_BASE}/api/conversations`);
        if (!res.ok) throw new Error("Failed to load list");
        
        conversations = await res.json();
        renderConversationsList();
    } catch (err) {
        console.error(err);
        setConnectedStatus(false);
        conversationsContainer.innerHTML = `
            <div class="welcome-screen">
                <p style="color: var(--color-red)">Ошибка загрузки списка разговоров. Проверьте, запущен ли Python сервер.</p>
            </div>
        `;
    }
}

async function loadConversationDetails(id, forceRender = false) {
    try {
        const res = await fetch(`${API_BASE}/api/conversations/${id}`);
        if (!res.ok) throw new Error("Failed to fetch conversation detail");
        
        const data = await res.json();
        
        // Generate a hash representing the current steps state to avoid redraws if nothing changed
        const steps = data.steps || [];
        const stepsCount = steps.length;
        
        // Simple hash of last step content
        let lastStepHash = "";
        if (stepsCount > 0) {
            const lastStep = steps[stepsCount - 1];
            lastStepHash = JSON.stringify(lastStep);
        }
        
        // Render only if steps count changed, active step changed, or we forced a render
        if (forceRender || stepsCount !== currentStepsCount || lastStepHash !== lastStepContentHash) {
            currentStepsCount = stepsCount;
            lastStepContentHash = lastStepHash;
            renderSteps(steps);
            updateStats(steps);
        }
    } catch (err) {
        console.error("Error loading chat details:", err);
    }
}

// --- Rendering Functions ---
function renderConversationsList() {
    conversationsContainer.innerHTML = "";
    
    if (conversations.length === 0) {
        conversationsContainer.innerHTML = `
            <div style="text-align: center; color: var(--text-secondary); padding-top: 20px;">
                Нет активных сессий чатов
            </div>
        `;
        return;
    }
    
    const searchText = searchInput.value.toLowerCase();
    
    conversations.forEach(c => {
        // Filter out if search pattern is active
        if (searchText && !c.id.toLowerCase().includes(searchText)) {
            return;
        }
        
        const dateStr = new Date(c.updated * 1000).toLocaleString("ru-RU", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit"
        });
        
        const sizeKb = (c.size / 1024).toFixed(1);
        
        const card = document.createElement("div");
        card.className = `conversation-card ${c.id === activeConversationId ? 'active' : ''}`;
        card.innerHTML = `
            <div class="card-title" title="${c.id}">${c.id}</div>
            <div class="card-meta">
                <span>${dateStr}</span>
                <span>${sizeKb} KB</span>
            </div>
        `;
        
        card.addEventListener("click", () => {
            if (activeConversationId !== c.id) {
                // Update active state in sidebar UI
                document.querySelectorAll(".conversation-card").forEach(el => el.classList.remove("active"));
                card.classList.add("active");
                
                // Select chat
                selectConversation(c.id);
            }
        });
        
        conversationsContainer.appendChild(card);
    });
}

function selectConversation(id) {
    activeConversationId = id;
    btnRefreshChat.removeAttribute("disabled");
    
    activeChatTitle.textContent = `Чат: ${id.slice(0, 8)}...`;
    activeChatMeta.textContent = `ID: ${id}`;
    
    // Show spinner in steps container
    stepsContainer.innerHTML = `
        <div class="loader-container">
            <div class="spinner"></div>
        </div>
    `;
    
    statsContainer.style.display = "none";
    currentStepsCount = 0;
    lastStepContentHash = "";
    
    loadConversationDetails(id, true);
}

function filterConversations() {
    renderConversationsList();
}

function updateStats(steps) {
    statsContainer.style.display = "flex";
    statSteps.textContent = steps.length;
    
    const commandSteps = steps.filter(s => s.type === "tool_call").length;
    statCommands.textContent = commandSteps;
}

function renderSteps(steps) {
    // If no steps at all, show empty screen
    if (steps.length === 0) {
        stepsContainer.innerHTML = `
            <div class="welcome-screen">
                <h3>Диалог пуст</h3>
                <p>В этом диалоге еще нет записанных шагов.</p>
            </div>
        `;
        return;
    }
    
    // Save scroll position
    const isAtBottom = stepsContainer.scrollHeight - stepsContainer.scrollTop <= stepsContainer.clientHeight + 100;
    
    stepsContainer.innerHTML = "";
    
    steps.forEach(step => {
        const card = document.createElement("div");
        card.className = `step-card type-${step.type}`;
        
        // Header
        const header = document.createElement("div");
        header.className = "step-header";
        
        const typeText = step.type.replace("_", " ");
        let iconMarkup = "";
        
        if (step.type === "user_input") {
            iconMarkup = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 6px;"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
        } else if (step.type === "tool_call") {
            iconMarkup = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 6px;"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>`;
        } else if (step.type === "tool_output") {
            iconMarkup = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 6px;"><rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/><line x1="7" y1="2" x2="7" y2="22"/></svg>`;
        } else if (step.type === "response") {
            iconMarkup = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="margin-right: 6px;"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`;
        }
        
        header.innerHTML = `
            <div class="step-type-badge">${iconMarkup}${typeText}</div>
            <div class="step-index">Шаг #${step.step_index} (Type: ${step.step_type})</div>
        `;
        card.appendChild(header);
        
        // 1. User Prompt
        if (step.type === "user_input" && step.user_input) {
            const content = document.createElement("div");
            content.className = "user-prompt-text";
            content.textContent = step.user_input;
            card.appendChild(content);
        }
        
        // 2. Thoughts Spoiler (for any step containing thought)
        if (step.thought) {
            const thoughtsSpoiler = document.createElement("div");
            thoughtsSpoiler.className = "thoughts-spoiler";
            
            // Check local storage to see if thoughts spoiler of this step was opened
            const isOpened = localStorage.getItem(`spoiler_${activeConversationId}_${step.step_index}`) === "open";
            if (isOpened) {
                thoughtsSpoiler.classList.add("open");
            }
            
            thoughtsSpoiler.innerHTML = `
                <div class="thoughts-header">
                    <div class="thoughts-title">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                        </svg>
                        Мысли ассистента (Thinking Chain)
                    </div>
                    <div class="thoughts-toggle-icon">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <polyline points="6 9 12 15 18 9"/>
                        </svg>
                    </div>
                </div>
                <div class="thoughts-content">${escapeHTML(step.thought)}</div>
            `;
            
            // Toggle event
            thoughtsSpoiler.querySelector(".thoughts-header").addEventListener("click", () => {
                thoughtsSpoiler.classList.toggle("open");
                const isOpen = thoughtsSpoiler.classList.contains("open");
                localStorage.setItem(`spoiler_${activeConversationId}_${step.step_index}`, isOpen ? "open" : "close");
            });
            
            card.appendChild(thoughtsSpoiler);
        }
        
        // 3. Tool Call details
        if (step.tool_call) {
            const toolCallContainer = document.createElement("div");
            toolCallContainer.className = "code-container";
            
            let formattedArgs = step.tool_call.arguments;
            try {
                // Try to prettify JSON arguments
                const parsedArgs = JSON.parse(step.tool_call.arguments);
                formattedArgs = JSON.stringify(parsedArgs, null, 2);
            } catch {}
            
            toolCallContainer.innerHTML = `
                <div class="code-title">Вызов инструмента: ${step.tool_call.name}</div>
                <pre class="code-text">${escapeHTML(formattedArgs)}</pre>
            `;
            card.appendChild(toolCallContainer);
        }
        
        // 4. Tool Output details
        if (step.tool_output) {
            const toolOutputContainer = document.createElement("div");
            toolOutputContainer.className = "terminal-container";
            toolOutputContainer.innerHTML = `
                <div class="code-title" style="color: var(--text-secondary)">Вывод инструмента / консоль</div>
                <pre class="terminal-text">${escapeHTML(step.tool_output)}</pre>
            `;
            card.appendChild(toolOutputContainer);
        }
        
        // 5. Final Response
        if (step.type === "response" && step.response) {
            const content = document.createElement("div");
            content.className = "agent-response-text";
            content.innerHTML = formatMarkdown(step.response);
            card.appendChild(content);
        }
        
        stepsContainer.appendChild(card);
    });
    
    // Auto-scroll to bottom if user was already at the bottom
    if (isAtBottom) {
        stepsContainer.scrollTop = stepsContainer.scrollHeight;
    }
}

// --- Helper Functions ---
function escapeHTML(str) {
    if (!str) return "";
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatMarkdown(text) {
    if (!text) return "";
    
    // Simple parser for basic markdown features
    let html = escapeHTML(text);
    
    // Preformatted code blocks
    html = html.replace(/```([\s\S]*?)```/g, (match, code) => {
        return `<pre class="terminal-container" style="margin: 10px 0;"><code class="terminal-text">${code.trim()}</code></pre>`;
    });
    
    // Inline code
    html = html.replace(/`([^`\n]+)`/g, '<code style="background: rgba(255,255,255,0.06); padding: 2px 5px; border-radius: 4px; font-family: var(--font-mono); font-size: 0.9em; color: var(--color-cyan);">$1</code>');
    
    // Bold
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    
    // Line breaks
    html = html.replace(/\n/g, "<br>");
    
    return html;
}
