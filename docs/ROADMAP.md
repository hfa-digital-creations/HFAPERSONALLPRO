# HFA OS — Roadmap & Status

Source: original project proposal ("AI Operating System for HFA Digital
Creations"). Delivered in phases so the platform never becomes an
unmaintainable monolith.

| Phase | Scope | Status |
|---|---|---|
| **Phase 1** | Core architecture, auth, dashboard, AI chat, memory, PostgreSQL | ✅ Built (this commit) |
| Phase 2 | CRM, project management, quotations, invoices, knowledge base | 🔲 Not started |
| Phase 3 | Marketing agents, social media, research, automation workflows (n8n) | 🔲 Not started |
| Phase 4 | Finance, HR, analytics, reporting, server monitoring | 🔲 Not started |
| Phase 5 | Multi-agent orchestration, proactive recommendations, full voice control, production deploy | 🔲 Not started |

## What "Phase 1 built" means concretely

- Monorepo (`client/`, `server/`) with npm workspaces.
- PostgreSQL + pgvector via Docker Compose, with a hand-rolled SQL migration
  runner (`server/src/db/migrate.js`) — no ORM, full control over schema.
- Core tables: `users`, `refresh_tokens`, `clients`, `projects`, `tasks`,
  `meetings`, `payments`, `conversations`, `messages`, `ai_memory`,
  `notifications` (10 of the ~60 tables in the full vision — CRM/Projects/
  Finance basics only; HR, marketing, content, campaigns etc. come in later
  phases).
- JWT access token (in-memory on client) + httpOnly refresh token cookie,
  rotated on every refresh, role-based middleware (`owner`/`admin`/`employee`).
- AI engine behind a provider interface (`server/src/ai-engine`): `stub`
  provider returns canned replies and deterministic embeddings so the whole
  chat → memory → pgvector pipeline is exercised end-to-end without a model
  running; swap to `ollama` provider via `AI_ENGINE_PROVIDER=ollama` once
  Ollama + Qwen3/DeepSeek are installed locally.
  Real embeddings then require re-embedding anything written by the stub.
- Socket.IO wired with JWT auth on the handshake (per-user rooms), ready for
  live dashboard/notification pushes — not yet emitting real events.
- React dashboard: sidebar matching the proposal's left menu, CEO dashboard
  stat cards wired to real data, CRM (client list/create), Projects (Kanban
  view), AI Assistant chat page. Finance/Marketing/Website/Analytics/
  Knowledge/Documents/Automation/Settings are placeholder pages that state
  which phase will build them — not stubbed-out fake functionality.

## Explicitly not built yet

Voice (Whisper.cpp/Piper/wake word), the other ~20 specialized agents,
n8n automation workflows, MinIO file storage wiring, HR/Finance/Marketing
modules, WhatsApp/Gmail/Calendar integrations, production Docker/Nginx
deploy. These are Phase 2+ per the roadmap above — see `agents/README.md`,
`workflows/README.md`, `docker/README.md` for where each will land.
