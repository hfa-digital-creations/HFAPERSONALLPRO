# HFA OS

AI Operating System for HFA Digital Creations. See `docs/ROADMAP.md` for
what's built vs. planned.

## Structure

```
HFA-OS/
├── client/        React + Vite + Tailwind dashboard
├── server/        Node + Express API (auth, CRM, projects, AI chat, sockets)
├── agents/        Future specialized agents (Phase 4+)
├── workflows/      n8n runs via docker-compose; workflows are built in its UI
├── vector-db/       Notes on the pgvector setup (lives inside postgres)
├── docker/         Production Dockerfiles (Phase 5)
├── nginx/          Reverse proxy config (Phase 5)
├── deployment/      VPS deploy scripts (Phase 5)
├── docs/           Roadmap and architecture notes
├── scripts/        Dev helper scripts
├── uploads/        Local file storage (gitignored contents)
└── backups/        DB backups (gitignored contents)
```

## Prerequisites

- Node.js 20+
- Docker Desktop (for Postgres/pgvector, Redis, MinIO, n8n)

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Copy env files
cp .env.example .env
cp client/.env.example client/.env

# 3. Start Postgres, Redis, MinIO, n8n
npm run db:up

# 4. Run migrations, then seed an owner account
npm run db:migrate
npm run db:seed
#   -> creates admin@hfadigital.in / ChangeMe123! (change this immediately)

# 5. Start both client and server in dev mode
npm run dev
```

- Client: http://localhost:5173
- Server API: http://localhost:4000/api/health

## AI engine

`.env.example` defaults to `AI_ENGINE_PROVIDER=stub` so a fresh clone runs
without any extra setup. For real responses, install
[Ollama](https://ollama.com), pull the two models, and set
`AI_ENGINE_PROVIDER=ollama`:

```bash
ollama pull qwen3
ollama pull nomic-embed-text
```

Notes from getting this running:

- The first request after Ollama starts pays a one-time model-load cost
  (tens of seconds on an 8GB GPU with qwen3's ~5GB weights); subsequent
  requests are fast (~1-3s) while the model stays warm.
- `server/src/ai-engine/providers/ollama.provider.js` sends `think: false`
  — qwen3's reasoning/"thinking" mode roughly 10x's latency for little
  benefit on short assistant replies. Remove that flag if you want visible
  chain-of-thought instead of speed.
- Set `AI_ENGINE_PROVIDER=stub` to fall back to canned replies + deterministic
  embeddings (useful for working on the app without a GPU/Ollama running —
  the whole chat → memory → pgvector pipeline still works, just not with
  real model output).

## Research Agent

Off by default — without a search API key, it would just be the LLM making
up "competitor research," which is worse than useless for business
decisions. To enable real web search + cited summaries:

```
TAVILY_API_KEY=your_key_here   # free tier at https://tavily.com
```

## Automation (n8n)

Runs at http://localhost:5678 (basic auth from `N8N_USER`/`N8N_PASSWORD` in
`.env`) once `npm run db:up` is running. HFA OS doesn't push workflows into
it automatically — build them in the n8n editor, e.g. a Postgres node
against this app's database or an HTTP node against `/api/*`.

## Resetting the database

```bash
bash scripts/reset-db.sh
```
