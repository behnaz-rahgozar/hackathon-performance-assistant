# hackathon-performance-assistant

An **AI agent** for team productivity. It connects your task tracker and Slack, lets you set and track personal goals, and uses an AI agent to give you real-time insights, coaching, and performance analysis — all in one web app.

The agent is context-aware: it reads your tasks, Slack messages, goals, and focus sessions, then answers questions, surfaces blockers, and helps you prioritize — acting as an always-on productivity coach for individuals and teams.

---

## Features

### 📂 Sources
- **Upload task files** — CSV or JSON from any task tracker (Jira, Linear, Notion exports, etc.)
- **Connect Slack** — fetch recent messages from a channel using a bot token
- **Load demo data** — one-click marketing team demo (15 tasks + 10 Slack messages + goals + focus history)

### 💬 AI Chat
- Ask questions about your workload, blockers, priorities, and team performance
- The assistant has full awareness of your loaded tasks, Slack messages, goals, and focus sessions
- Maintains conversation history across turns
- All LLM calls are server-side — your API key is never exposed to the browser

### 📊 Dashboard
- **Task KPIs** — completion rate, work quality score, blocked task count
- **Slack KPIs** — average response time, message volume
- **Focus KPIs** — tracked focus hours, session count
- **AI usage** — query count, estimated time saved
- **Productivity score** — weighted formula combining all signals
- **Status breakdown** — visual bars for done / in-progress / review / blocked / todo
- **Team workload** — per-assignee cards with progress bars

### 🎯 Focus Tracker
- Start/stop focus sessions with a timer
- Crash recovery — interrupted sessions are saved on page reload
- **Today timeline** — visual 8am–8pm track of focus vs off time
- **Week/Month history** — bar chart of daily focus hours
- **Date picker** — view any past day's timeline
- **Mini calendar** — shows which days had focus sessions

### 🏆 Goals
- **Add your own goals** — create weekly, monthly, or quarterly goals at any time
- Track progress 0–100% with +/− controls
- Mark goals done / incomplete
- Filter by time period (This Week / This Month / This Quarter / All)
- Goals are automatically included in the AI agent's context — ask it how you're tracking against your goals

---

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Node.js 18+ (ESM modules) |
| Framework | Express.js |
| AI | OpenAI SDK → LiteLLM proxy → Claude Sonnet |
| File uploads | Multer (in-memory, 2 MB limit) |
| Frontend | Vanilla JS + CSS (no build step) |
| Deployment | Vercel (serverless) |

---

## Setup

```bash
# 1. Install dependencies
cd hackathon-performance-assistant
npm install

# 2. Create your local .env
cp .env.example .env
# Edit .env and fill in LITELLM_API_KEY

# 3. Run locally
npm start          # production mode
npm run dev        # dev mode (auto-restart on file changes)
```

Open **http://localhost:3000** in your browser.

---

## Environment Variables

Create a `.env` file (never commit it — it's gitignored):

```env
# LiteLLM / OpenAI-compatible API (required)
LITELLM_API_KEY=sk-...
LITELLM_BASE_URL=https://litellm.deriv.ai/v1
MODEL_NAME=claude-sonnet-4-6

# Server (optional)
PORT=3000
```

| Variable | Required | Default | Description |
|---|---|---|---|
| `LITELLM_API_KEY` | ✅ Yes | — | LiteLLM proxy API key |
| `LITELLM_BASE_URL` | No | `https://litellm.deriv.ai/v1` | LiteLLM proxy base URL |
| `MODEL_NAME` | No | `claude-sonnet-4-6` | Model to use |
| `PORT` | No | `3000` | HTTP server port |

> ⚠️ **Security**: `LITELLM_API_KEY` must only be in your local `.env`. Do **not** add it as a Vercel environment variable — the app does not need it there because all LLM calls are server-side and the key is never sent to the browser.

---

## API Endpoints

### `GET /`
Serves the frontend (`public/index.html`).

---

### `POST /sources/tasks`
Upload a task tracker file (CSV or JSON, max 2 MB).

**Form data:** `file` — a `.csv` or `.json` file

**CSV format:**
```
title,status,assignee,due_date,priority
Fix login bug,in-progress,Alice,2026-07-20,high
Write tests,todo,Bob,2026-07-25,medium
```

**Response:**
```json
{ "ok": true, "count": 2, "taskContext": "## Tasks\n- [in-progress] Fix login bug..." }
```

---

### `POST /sources/slack`
Fetch messages from a Slack channel.

**Request body:**
```json
{ "token": "xoxb-...", "channel": "general" }
```

**Response:**
```json
{ "ok": true, "count": 50, "channel": "general", "slackContext": "## Slack messages..." }
```

---

### `POST /sources/demo`
Load built-in marketing team demo data (tasks + Slack messages).

**Response:**
```json
{ "ok": true, "tasks": 15, "messages": 10, "taskContext": "...", "slackContext": "..." }
```

---

### `GET /sources/status`
Check whether tasks and Slack data are loaded in memory.

**Response:**
```json
{ "tasks": "loaded", "slack": "empty" }
```

---

### `POST /sources/clear`
Clear all in-memory source data.

**Response:**
```json
{ "ok": true }
```

---

### `POST /chat`
Chat with the AI performance assistant.

**Request body:**
```json
{
  "message": "Who has the most blocked tasks?",
  "history": [
    { "role": "user", "content": "Load the team data" },
    { "role": "assistant", "content": "Done! I can see 15 tasks..." }
  ],
  "context": "## Tasks\n..."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `message` | string | ✅ | User's message |
| `history` | array | No | Previous `{role, content}` turns (last 20 used) |
| `context` | string | No | Task/Slack/goals context string (client can pass this to survive serverless restarts) |

**Response:**
```json
{ "reply": "Sarah Chen has 2 blocked tasks..." }
```

---

### `POST /analyze`
Analyze code or a URL for performance issues.

**Request body (code):**
```json
{ "code": "for(let i=0;i<arr.length;i++){...}", "type": "code" }
```

**Request body (URL):**
```json
{ "url": "https://example.com", "type": "url" }
```

**Response:**
```json
{
  "source": "code-snippet",
  "type": "code",
  "score": 72,
  "summary": "Several medium-priority issues found.",
  "issues": [
    {
      "severity": "high",
      "title": "Repeated array length lookup",
      "description": "arr.length is evaluated on every iteration",
      "fix": "Cache arr.length in a variable before the loop"
    }
  ],
  "recommendations": ["Cache array length"],
  "analyzedAt": "2026-07-13T10:00:00.000Z"
}
```

---

### `POST /report`
Generate a Markdown performance report from raw metrics.

**Request body:**
```json
{
  "metrics": {
    "FCP": "1.2s",
    "LCP": "3.8s",
    "TTI": "5.1s",
    "CLS": 0.15,
    "TTFB": "420ms"
  }
}
```

**Response:**
```json
{ "report": "## Performance Report\n..." }
```

---

## Project Structure

```
hackathon-performance-assistant/
├── src/
│   ├── index.js              # Express server, all route handlers
│   ├── client.js             # LiteLLM-compatible OpenAI client (shared)
│   ├── assistant.js          # AI chat logic with context injection
│   ├── analyzer.js           # Code/URL performance analysis via LLM
│   ├── reporter.js           # Markdown report generation from metrics
│   └── sources/
│       ├── taskTracker.js    # Parse CSV/JSON task files, build context string
│       └── slack.js          # Fetch Slack messages via Web API, build context
├── public/
│   ├── index.html            # Single-page app shell (5 tabs)
│   ├── app.js                # All frontend logic (chat, focus tracker, goals, dashboard)
│   ├── style.css             # UI styles
│   └── demo-tasks.csv        # Sample task CSV for reference
├── .env                      # Local secrets (gitignored)
├── .env.example              # Template for .env
├── .gitignore
├── vercel.json               # Vercel serverless config
└── package.json
```

---

## Deploy to Vercel

```bash
# Install Vercel CLI (if not already installed)
npm i -g vercel

# Deploy
cd hackathon-performance-assistant
vercel

# Set environment variables (do NOT add LITELLM_API_KEY — not needed on Vercel)
vercel env add LITELLM_BASE_URL
vercel env add MODEL_NAME
```

> The app is designed to work without `LITELLM_API_KEY` on Vercel. All AI calls require the key, so the `/chat`, `/analyze`, and `/report` endpoints will return errors on Vercel unless you add the key there — but only do so if you understand the security implications and have rotated the key since any prior public exposure.

---

## Security Notes

- **No API key in browser**: The `/config` endpoint that previously exposed `LITELLM_API_KEY` to the browser has been removed. All LLM calls go through the Express backend.
- **`.env` is gitignored**: Secrets never leave your local machine unless explicitly added to Vercel.
- **Context size limit**: Client-provided context is capped at 12,000 characters server-side to prevent prompt injection abuse.
- **History validation**: Only `user` and `assistant` role messages with string content are accepted in chat history.
- **File upload limits**: Task files are capped at 2 MB and processed in memory only (never written to disk).