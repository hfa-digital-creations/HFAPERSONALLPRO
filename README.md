# HFA OS

AI Operating System for HFA Digital Creations. See `docs/ROADMAP.md` for
what's built vs. planned.

## Structure

```
HFA-OS/
├── client/        React + Vite + Tailwind dashboard
├── server/        Node + Express API (auth, CRM, projects, AI chat, sockets)
├── agents/        Future specialized agents (Phase 6+)
├── workflows/      n8n runs via docker-compose; workflows are built in its UI
├── vector-db/       Notes on the pgvector setup (lives inside postgres)
├── docker/         Production Dockerfiles (client + server)
├── nginx/          Reverse proxy config, baked into the client image
├── deployment/      Production docker-compose stack + deploy notes
├── docs/           Roadmap and architecture notes
├── scripts/        Dev helper scripts
├── uploads/        Unused since Phase 6 (MinIO) — old dev files, gitignored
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

## Voice

Fully local — whisper.cpp for speech-to-text, Piper for text-to-speech, no
audio ever leaves your machine (deliberately not the browser's Web Speech
API, which routes through Google/Apple's cloud in most browsers). One-time
setup:

```bash
bash scripts/setup-voice.sh
```

Downloads prebuilt Windows binaries + models into `server/vendor/` (gitignored,
~250MB total — a `base.en` Whisper model and a medium-quality Piper voice).
`npm run dev:server` then spawns `whisper-server.exe` automatically and
keeps it warm; the mic button and voice toggle in the AI Assistant page
just work once that's done. If the binaries aren't present, voice endpoints
return a clear 503 instead of breaking anything else — check with:

```bash
curl http://localhost:4000/api/voice/status
```

Other platforms/architectures need different release assets — see the
download URLs in `scripts/setup-voice.sh` and swap in the right ones from
the [whisper.cpp](https://github.com/ggml-org/whisper.cpp/releases) and
[Piper](https://github.com/rhasspy/piper/releases) release pages.

### Wake word ("Hi Dude")

Hands-free activation on the AI Assistant page — say your wake phrase
(default `Hi Dude`, customizable in Settings) instead of clicking the mic.
It's not a dedicated wake-word model (openWakeWord/Porcupine) — it loops
~4s audio clips through the same local whisper.cpp pipeline and does plain
text matching, which is what lets it support any phrase you type into
Settings with zero training. The trade-off is continuous local
transcription while listening is on, so it's opt-in per session, not
always-on by default.

## Production deploy

See `deployment/README.md` for the full `docker-compose.prod.yml` stack
(builds `docker/server.Dockerfile` + `docker/client.Dockerfile`, serves
through the nginx config in `nginx/nginx.conf`). Short version:

```bash
cp .env.example .env   # fill in real secrets first
docker compose -f deployment/docker-compose.prod.yml --env-file .env up -d --build
docker compose -f deployment/docker-compose.prod.yml exec server node src/db/migrate.js
```

Voice doesn't carry over to this image (Windows-only vendored binaries) —
see `docker/README.md`.

## File storage (MinIO)

Proposals, invoices, and HR offer letters generate straight to the MinIO
bucket brought up by `npm run db:up` (`MINIO_BUCKET` in `.env`, default
`hfa-os`) — the server creates the bucket on startup if it doesn't exist.
Downloads still go through the app's own authenticated `/api/*/download`
routes (streamed server-side), not presigned MinIO URLs. Browse the bucket
directly at the MinIO console: http://localhost:9001
(`MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD` from `.env`).

## Resetting the database

```bash
bash scripts/reset-db.sh
```
