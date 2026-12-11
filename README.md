# MBM Book

A distributed, multi-language notebook platform — like Google Colab meets Jupyter — with **live code execution**, **notebook persistence**, and **LAN hosting** across multiple PCs. No internet required.

![MBM Book](logo.png)

---

## Features

- **Colab-like UI** — Monaco code editor, markdown cells, real-time output
- **Multi-language** — Python, JavaScript, C/C++, Java, Go, Rust, and 20+ more
- **Auto-save** — Notebooks persist in browser localStorage (survives refresh)
- **Download as .ipynb** — Export notebooks in Jupyter-compatible format
- **Dark / Mix / Light themes** — Full theme support with animated UI
- **Docker isolation** — Sandboxed code execution (optional, falls back to subprocess)
- **LAN hosting** — Host on any PC, access from others via ethernet — no WiFi needed
- **AI Coding Assistant (planned)** — Explain, debug, generate, and improve code with English, Hindi, and simple-English responses

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript, Monaco Editor, Tailwind CSS, Zustand |
| Backend | Python 3.11+, FastAPI, Uvicorn, SQLAlchemy, aiosqlite |
| Execution | Docker containers (preferred) or direct subprocess |
| Database | SQLite (dev) / PostgreSQL (prod) |
| Communication | WebSocket (live code output) |

---

## Quick Start — Host on Any PC

### Prerequisites

- **Python 3.11+** — [python.org/downloads](https://www.python.org/downloads/)
- **Node.js 18+** — [nodejs.org](https://nodejs.org/)
- **Docker Desktop** (optional) — [docker.com](https://www.docker.com/products/docker-desktop/) — for sandboxed execution
- **Git** — [git-scm.com](https://git-scm.com/)

### 1. Clone the repo

```bash
git clone https://github.com/RamMAC17/Mbmbook.git
cd Mbmbook
```

### 2. Find your PC's IP address

```powershell
# Windows (PowerShell)
(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.*' } | Select-Object -First 1).IPAddress
```

```bash
# Linux/Mac
hostname -I | awk '{print $1}'
```

Write down this IP (e.g. `192.168.1.10`). You'll need it below.

### 3. Configure environment

```bash
# Copy the example env file
cp .env.example .env
```

Edit `.env` and set **your PC's IP**:

```env
MBM_DEBUG=true
MBM_HOST=0.0.0.0
MBM_PORT=8000
MBM_HOST_IP=YOUR_IP_HERE
MBM_ALLOWED_SUBNET=192.168.0.0/16,169.254.0.0/16,172.16.0.0/12,10.0.0.0/8
MBM_SECRET_KEY=mbmbook-dev-key-change-in-production
MBM_DATABASE_URL=sqlite+aiosqlite:///data/mbmbook.db
```

### 4. Update the frontend proxy

Edit `frontend/vite.config.ts` and replace the IP with **your PC's IP**:

```typescript
proxy: {
  '/api': {
    target: 'http://YOUR_IP_HERE:8000',
    changeOrigin: true,
  },
  '/ws': {
    target: 'ws://YOUR_IP_HERE:8000',
    ws: true,
  },
},
```

### 5. Install backend dependencies

```powershell
# Windows — open PowerShell in the project root
pip install fastapi uvicorn[standard] websockets sqlalchemy aiosqlite pydantic pydantic-settings python-jose[cryptography] passlib[bcrypt] python-multipart psutil GPUtil httpx aiofiles orjson
```

### 6. Install frontend dependencies

```bash
cd frontend
npm install
cd ..
```

### 7. Build Docker kernel (optional — for sandboxed execution)

```bash
docker build -t mbmbook-kernel-python kernels/docker/python/
```

> If Docker is not installed or not running, code runs directly via subprocess (still works fine).

### 8. Start the servers

**Terminal 1 — Backend:**
```powershell
python -m uvicorn backend.app:app --host 0.0.0.0 --port 8000 --reload
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
```

### 9. Open in browser

- **On the host PC:** http://localhost:3000
- **From other PCs on the network:** http://YOUR_IP_HERE:3000

---

## Host Across Multiple PCs (No WiFi / No Internet)

You can run MBM Book on a private network of 2–4+ PCs using just **ethernet cables** and an optional **switch**. No router, no WiFi, no internet needed.

### Hardware needed

| Setup | Hardware | Cost |
|-------|----------|------|
| 2 PCs | 1 ethernet cable | ~₹50 |
| 3-4 PCs | 1 ethernet switch (5-port) + cables | ~₹400-600 |

### Network setup

1. **Connect** all PCs to the switch (or directly for 2 PCs)
2. **Set static IPs** on each PC — Windows: `Settings → Network → Ethernet → IP settings → Manual`

| PC | Role | IP Address | Subnet Mask |
|----|------|-----------|-------------|
| PC1 | **Server (host)** | `192.168.1.1` | `255.255.255.0` |
| PC2 | Client | `192.168.1.2` | `255.255.255.0` |
| PC3 | Client | `192.168.1.3` | `255.255.255.0` |
| PC4 | Client | `192.168.1.4` | `255.255.255.0` |

3. **On PC1 (server)** — clone the repo, set `MBM_HOST_IP=192.168.1.1` in `.env`, update `vite.config.ts` proxy to `192.168.1.1`, then start both servers (steps 5-8 above)
4. **On all other PCs** — open browser and go to: **http://192.168.1.1:3000**

> **Security:** Only PCs physically connected to the switch/cable can access MBM Book. The `MBM_ALLOWED_SUBNET` config controls which IP ranges are permitted.

### Using APIPA (zero-config for 2 PCs)

If you connect two PCs with just an ethernet cable and **don't set static IPs**, Windows will auto-assign IPs in the `169.254.x.x` range (APIPA). MBM Book allows this range by default.

1. Connect the two PCs with an ethernet cable
2. Wait ~30 seconds for auto-IP assignment
3. Run `ipconfig` on each PC to find the assigned `169.254.x.x` address
4. Set that IP in `.env` and `vite.config.ts` on the server PC
5. Start MBM Book and access from the other PC

---

## Project Structure

```
Mbmbook/
├── backend/                # FastAPI backend
│   ├── api/                # REST + WebSocket endpoints
│   │   ├── notebooks.py    # Notebook CRUD API
│   │   └── ws.py           # WebSocket handler (code execution)
│   ├── core/               # Config, security, database
│   │   └── config.py       # Settings (env-based)
│   └── services/           # Business logic
│       ├── kernel_manager.py   # Docker/subprocess execution
│       └── kernel_registry.py  # Language definitions (25+)
├── frontend/               # React frontend
│   ├── public/             # Static assets (logo.png)
│   └── src/
│       ├── components/     # UI components (Notebook, Cells, Toolbar, Sidebar)
│       ├── services/       # WebSocket client
│       └── stores/         # Zustand state (notebook, theme)
├── kernels/                # Kernel definitions
│   └── docker/python/      # Python kernel Dockerfile
├── data/                   # Runtime data (SQLite DB)
├── .env.example            # Environment template
├── docker-compose.yml      # Docker services
└── pyproject.toml          # Python project config
```

---

## Supported Languages

Python, JavaScript, TypeScript, C, C++, Java, Go, Rust, C#, Ruby, PHP, R, Julia, Scala, Kotlin, Swift, Perl, Haskell, Lua, Bash, SQL, and more.

> Language support depends on having the compiler/interpreter installed on the host PC (subprocess mode) or the Docker kernel image built.

---

## Configuration

All settings use the `MBM_` prefix and can be set in `.env`:

| Variable | Default | Description |
|----------|---------|-------------|
| `MBM_HOST` | `0.0.0.0` | Bind address |
| `MBM_PORT` | `8000` | Backend port |
| `MBM_HOST_IP` | `10.10.13.242` | Your PC's LAN IP |
| `MBM_ALLOWED_SUBNET` | `192.168.0.0/16,...` | Comma-separated allowed subnets |
| `MBM_DATABASE_URL` | `sqlite+aiosqlite:///data/mbmbook.db` | Database connection |
| `MBM_KERNEL_TIMEOUT` | `3600` | Max execution time (seconds) |
| `MBM_MAX_KERNELS_PER_NODE` | `10` | Max concurrent kernels |

---

## License

MBM
## AI Coding Assistant — Software Feature Specification (SRS)

**Project:** MBM Book  
**Feature:** AI Coding Assistant  
**Version:** 1.0  
**Priority:** High  
**Development Approach:** Modular, Non-Breaking Integration

---

## 1. OBJECTIVE

Develop an AI Coding Assistant inside MBM Book that helps students understand, write, debug, and improve programming code.

The assistant should work alongside the existing notebook editor without replacing or modifying its existing functionality.

It should support beginner-friendly explanations in simple English and Hindi.

## 2. STRICT EXISTING CODE PROTECTION RULES

These rules are mandatory.

1. Do not rewrite existing source files.
2. Do not delete existing functions, components, APIs, or features.
3. Do not change the existing notebook execution system.
4. Do not modify Monaco Editor configuration.
5. Do not modify notebook saving or auto-save functionality.
6. Do not change existing authentication or WebSocket logic.
7. Do not change existing database models or schemas.
8. Do not change the existing UI theme or layout.
9. Do not upgrade or replace existing dependencies unnecessarily.
10. Do not modify existing Docker or kernel execution configurations.

### Integration rule

- Create new independent frontend and backend modules.
- Use existing APIs and components through their public interfaces.
- Only make the minimum necessary additions to register the new module.
- Never replace existing code to integrate the feature.
- If an existing file requires modification, preserve all existing code and make only a small, clearly documented addition.
- Before editing, inspect the repository and create a Git checkpoint or backup.
- Show a list of planned file changes before implementation.

If safe integration is not possible without a major existing-code change, stop and explain the issue instead of rewriting the old code.

## 3. CORE FEATURES

### A. AI Chat Assistant

Provide a chatbot interface inside MBM Book.

Features:
- Ask programming questions.
- Get programming explanations.
- Ask follow-up questions.
- Maintain conversation context during a session.
- Clear conversation option.
- New chat option.
- Copy AI responses.
- Loading indicator.
- Error handling.

### B. Explain Code

Users can paste or select code and click "Explain Code".

AI should:
- Explain code line by line.
- Describe functions and variables.
- Explain the logic.
- Explain the output.
- Identify important programming concepts.
- Provide a beginner-friendly explanation.

### C. Debug Code

Add a "Debug Code" feature.

Users can provide:
- Source code.
- Error message.
- Programming language.

AI should:
- Identify the likely cause of the error.
- Explain why the error occurs.
- Suggest corrected code.
- Explain the changes.
- Provide a corrected code block.

Important: AI must not automatically execute the suggested code.

### D. Generate Code

Add a "Generate Code" feature.

Users can describe what they want to build.

AI should:
- Generate code.
- Use the selected programming language.
- Explain the generated code.
- Include comments where useful.
- Provide sample input and output when relevant.

### E. Improve Code

Add an "Improve Code" feature.

AI should:
- Suggest cleaner code.
- Improve readability.
- Identify unnecessary repetition.
- Suggest better variable names.
- Explain optimization opportunities.

Never silently replace the original code.

### F. Hindi and English Support

Provide language selection:

- English
- Hindi
- Simple English

AI responses should follow the selected language.

## 4. PROGRAMMING LANGUAGE SUPPORT

The assistant should support:

- Python
- C
- C++
- Java
- JavaScript
- TypeScript
- HTML
- CSS
- SQL
- Go
- Rust

Language support must match the selected language in the editor whenever available.

## 5. USER INTERFACE REQUIREMENTS

Create a modern, responsive AI assistant panel.

UI elements:

1. AI Assistant button in the existing application toolbar.
2. Chat panel or sidebar.
3. Message input box.
4. Send button.
5. Clear chat button.
6. New chat button.
7. Language selector.
8. Explain Code button.
9. Debug Code button.
10. Generate Code button.
11. Improve Code button.
12. Copy response button.
13. Insert into Notebook button.
14. Loading indicator.
15. Error message display.

### UI Design

- Follow the existing MBM Book design system.
- Support Dark, Light, and Mix themes.
- Use existing Tailwind CSS styling conventions.
- Responsive for desktop and mobile.
- Do not disturb the notebook editor layout.
- Assistant panel should be independently openable and closable.

## 6. NOTEBOOK INTEGRATION

The AI assistant should optionally receive:

- Current notebook programming language.
- Current selected cell code.
- Current cell type.
- User-provided error message.

Provide these actions:

**Explain:** Send selected code to AI for explanation.

**Debug:** Send code and error message for debugging.

**Insert:** Allow the user to insert generated code into a notebook cell after confirmation.

Important:
- Never overwrite existing cell content automatically.
- Never execute AI-generated code automatically.
- Never change notebook contents without user confirmation.
- Preserve existing notebook state and auto-save behavior.

## 7. BACKEND ARCHITECTURE

Create a separate backend module.

Suggested new files:

backend/api/ai_assistant.py
backend/services/ai_service.py
backend/schemas/ai_assistant.py

Requirements:

- Use FastAPI.
- Create independent API endpoints.
- Use Pydantic request and response validation.
- Keep AI provider logic separate from API routes.
- Use asynchronous HTTP requests.
- Implement request timeouts.
- Handle API errors gracefully.
- Keep API keys on the backend only.

Suggested endpoints:

POST /api/v1/ai/chat
POST /api/v1/ai/explain
POST /api/v1/ai/debug
POST /api/v1/ai/generate
POST /api/v1/ai/improve

GET /api/v1/ai/health

## 8. AI PROVIDER CONFIGURATION

Use a configurable AI provider.

Configuration through environment variables:

AI_ENABLED=true
AI_PROVIDER=openai
AI_API_KEY=
AI_MODEL=
AI_BASE_URL=
AI_TIMEOUT=60

Requirements:

- Never hardcode API keys.
- Never expose API keys to frontend.
- Add optional settings to .env.example without changing existing values.
- If AI is disabled or API key is missing, show a helpful message.
- Keep provider integration replaceable so another compatible AI provider can be added later.

## 9. FRONTEND ARCHITECTURE

Create separate frontend modules.

Suggested files:

frontend/src/components/ai/AIAssistant.tsx
frontend/src/components/ai/AIChatPanel.tsx
frontend/src/components/ai/AIMessage.tsx
frontend/src/components/ai/AIInput.tsx
frontend/src/components/ai/AIActionButtons.tsx

frontend/src/services/aiService.ts
frontend/src/stores/aiStore.ts

Requirements:

- Use React and TypeScript.
- Use Zustand for assistant state.
- Use existing API conventions.
- Keep AI state separate from notebook state.
- Do not introduce unnecessary dependencies.
- Reuse existing theme and UI styles.

## 10. SECURITY REQUIREMENTS

- API keys must remain server-side.
- Validate input size and request payloads.
- Apply rate limiting to AI requests.
- Avoid logging API keys or sensitive code.
- Handle provider failures safely.
- Do not allow AI responses to trigger code execution.
- Do not trust AI-generated output as executable or safe code.
- Restrict request sizes and set sensible token limits.

## 11. ERROR HANDLING

Handle:

- Missing API key.
- Invalid API key.
- Provider unavailable.
- Network timeout.
- Empty user message.
- Unsupported programming language.
- Large code input.
- Rate limit exceeded.
- Invalid AI response.

Show understandable messages instead of crashing the application.

## 12. TESTING REQUIREMENTS

Verify:

1. Existing notebooks still open.
2. Existing code cells still execute.
3. Existing Markdown cells still work.
4. Existing auto-save still works.
5. Existing WebSocket output still works.
6. Existing themes still work.
7. AI chat works.
8. Explain Code works.
9. Debug Code works.
10. Generate Code works.
11. Improve Code works.
12. AI-generated code inserts only after confirmation.
13. Mobile layout works.
14. Missing API key does not crash MBM Book.
15. Existing APIs remain functional.

Run existing tests if available, and run frontend TypeScript/build checks.

## 13. ACCEPTANCE CRITERIA

The feature is complete only when:

- AI assistant is accessible inside MBM Book.
- Users can ask programming questions.
- Users can explain, debug, generate, and improve code.
- Hindi and English responses work.
- AI-generated code can be copied or inserted after confirmation.
- Existing notebook functionality remains unchanged.
- Existing project build succeeds.
- No existing feature is removed or broken.

## 14. FINAL CODEX INSTRUCTIONS

Before starting:

1. Inspect the complete project structure.
2. Identify all files required for integration.
3. Prepare a list of new and modified files.
4. Identify possible compatibility risks.
5. Create a Git checkpoint if Git is available.

Then implement the feature in small steps.

After implementation:

- Show every new file created.
- Show every existing file modified.
- Explain why each existing file needed modification.
- Provide installation and configuration instructions.
- Provide testing results.
- Report any incomplete functionality honestly.

**MOST IMPORTANT: Preserve the original MBM Book project. Do not rewrite, replace, or remove existing code. Build AI Coding Assistant as an independent modular feature with minimal integration changes.**