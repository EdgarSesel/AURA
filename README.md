# AURA — Personal AI Operating System

AURA is a self-hosted personal AI assistant built around a semantic knowledge graph. It ingests documents, websites, emails, and conversations into a searchable memory graph, surfaces proactive insights, and lets you automate recurring tasks in plain English — all running locally on your machine.

## Features

**Memory & Knowledge**
- Semantic knowledge graph with vector search (local embeddings via `@xenova/transformers`)
- Ingest URLs, YouTube videos, PDFs, images, and plain text into memory
- Smart connection discovery — AURA automatically finds related nodes you haven't linked
- Full-text and semantic search across memory and conversation history

**AI Chat**
- Streaming chat with context injection from your knowledge graph
- Tool use — AURA can create/update memory nodes, search the web, and run tasks mid-conversation
- Voice input (Web Speech API) and text-to-speech output
- Conversation branching and session history

**Productivity**
- Kanban board backed by memory nodes (drag-and-drop tasks)
- Habit tracker with streaks and push reminders
- Markdown notes with auto-indexing into the graph
- Daily AI briefing with weather context and calendar events
- Mood tracker that adjusts AURA's communication style
- Natural language automations ("Every Monday, summarise my week")

**Integrations**
- Google Calendar — upcoming events injected into chat and briefings
- Email (IMAP) — imports and analyses emails as memory nodes
- OpenWeatherMap — local weather context in briefings
- Web push notifications

**Settings & Security**
- Multi-provider LLM routing (Groq → OpenRouter fallback) with per-user API key storage
- API keys encrypted at rest (AES-256-GCM)
- Encrypted backup/restore + optional Supabase cloud sync
- 6 colour themes + custom accent

## Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, Vite, Tailwind CSS, Framer Motion, React Flow |
| Backend | Node.js, Express, TypeScript |
| Database | SQLite (`better-sqlite3`) |
| Embeddings | `@xenova/transformers` (runs fully local, no API key needed) |
| LLM | Groq (primary) / OpenRouter (fallback) / Gemini (vision + fallback) |
| Auth | JWT + bcrypt |

## Getting Started

### Prerequisites
- Node.js 20+
- A free [Groq API key](https://console.groq.com) (primary LLM)

### Setup

```bash
# 1. Clone and install
git clone https://github.com/your-username/aura.git
cd aura
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env and set JWT_SECRET and GROQ_API_KEY at minimum

# 3. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and register an account. The SQLite database and local embeddings model are created automatically on first run.

### Optional configuration

All optional integrations are documented in [.env.example](.env.example):

| Integration | Purpose | Required |
|-------------|---------|---------|
| `OPENROUTER_API_KEY` | LLM fallback when Groq quota is exceeded | No |
| `GEMINI_API_KEY` | Image understanding + Gemini fallback | No |
| `GOOGLE_CLIENT_ID/SECRET` | Google Calendar sync | No |
| `OPENWEATHERMAP_API_KEY` | Weather-aware briefings | No |
| `VAPID_*` | Browser push notifications | No |

You can also enter API keys directly in the app under **Settings → API Keys** — they are encrypted before storage and never exposed in plaintext.

## Project Structure

```
├── server/
│   ├── index.ts          # Express app entry point
│   ├── db.ts             # SQLite schema + migrations
│   ├── lib/
│   │   ├── llm-router.ts # Multi-provider LLM routing with fallback
│   │   ├── scheduler.ts  # Cron jobs (briefing, embedding retry, habits, automations)
│   │   ├── apikeys.ts    # Encrypted per-user API key vault
│   │   ├── smart-connections.ts  # Automatic knowledge graph connection discovery
│   │   └── ...
│   ├── routes/           # REST API routes
│   └── middleware/       # Auth, rate limiting, error handling
├── src/
│   ├── components/       # React components
│   ├── context/          # Auth + theme providers
│   └── lib/              # Frontend utilities (API client, push, etc.)
├── embeddings.ts         # Local embedding model (Xenova/all-MiniLM-L6-v2)
└── .env.example          # Environment variable reference
```

## Scripts

```bash
npm run dev      # Start development server (backend + Vite HMR)
npm run build    # Production build
npm run lint     # TypeScript type check
```

## License

MIT
