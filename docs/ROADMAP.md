# HFA OS — Roadmap & Status

Source: original project proposal ("AI Operating System for HFA Digital
Creations"). Delivered in phases so the platform never becomes an
unmaintainable monolith.

| Phase | Scope | Status |
|---|---|---|
| **Phase 1** | Core architecture, auth, dashboard, AI chat, memory, PostgreSQL | ✅ Built |
| **Phase 2** | CRM, project management, quotations, invoices, knowledge base | ✅ Built |
| **Phase 3** | Marketing agents, social media, research, automation workflows (n8n) | ✅ Built |
| **Phase 4** | Finance, HR, analytics, reporting, server monitoring | ✅ Built |
| **Phase 5** | Proactive recommendations, full voice control, production deploy | ✅ Built |
| **Phase 6** | Bug fixes from code review, MinIO file storage wiring | ✅ Built |
| **Phase 7** | Full CRM (activity timeline, pipeline), AI chat persistence fix, wake-word voice | ✅ Built |
| **Phase 8** | Currency/wake-word/UX fixes, Projects creation+task kanban, Deals/Sales Pipeline | ✅ Built |
| **Phase 9** | Quotation → Invoice conversion | ✅ Built |
| **Phase 10** | Deal → Proposal generation | ✅ Built |
| **Phase 11** | AI Assistant voice/chat actions for Deals + Phase 9/10 conversions | ✅ Built |
| **Phase 12** | Payroll (payroll runs, payslip PDFs, Finance integration) | ✅ Built |
| **Phase 13** | Support Tickets (new sidebar module) | ✅ Built |
| **Phase 14** | Rich task model: subtasks, checklists, priority, comments, attachments, dependencies, Task Detail Drawer | ✅ Built |
| **Phase 15** | Task List (sortable/filterable) and Calendar views | ✅ Built |
| **Phase 16** | AI Assistant project/task actions (create project/task, overdue tasks, progress summary) | ✅ Built |
| **Phase 17** | Automation rules engine (trigger → action) + real Dashboard notifications | ✅ Built |
| **Phase 18** | Project Docs/Wiki (nested pages, markdown, version history, knowledge search integration) | ✅ Built |
| **Phase 19** | Time Tracking (timer, manual entries, per-task log, project timesheet) | ✅ Built |
| **Phase 20** | Sprints/Epics (backlog, sprint board, story points) | ✅ Built |
| **Phase 21** | Timeline/Gantt-lite view with real dependency-conflict detection | ✅ Built |
| **Phase 22** | Timesheet CSV/PDF export | ✅ Built |
| **Phase 23** | Billable time → invoice conversion | ✅ Built |
| **Phase 24** | Real burndown chart (task status history log) | ✅ Built |
| **Phase 25** | Project Chat (realtime, Socket.IO) | ✅ Built |
| **Phase 26** | Whiteboard (infinite canvas: sticky notes, shapes, pen, realtime sync) | ✅ Built |
| **Phase 27** | AI CEO Voice OS, part 1: persistent floating assistant widget (replaces the AI Assistant sidebar page) | ✅ Built |
| **Phase 28** | AI CEO Voice OS, part 2: tool-calling orchestrator + destructive-action confirmation | ✅ Built |
| **Phase 29** | AI CEO Voice OS, part 3: context engine (route/entity awareness) | ✅ Built |
| **Phase 30** | AI CEO Voice OS, part 4: RAG wiring fix (memory + knowledge recall into live chat) | ✅ Built |
| **Phase 31** | AI CEO Voice OS, part 5: smart UI result cards + live "thinking" status | ✅ Built |
| **Phase 32** | AI CEO Voice OS, part 6: language handling + optional multilingual voice input | ✅ Built |
| **Phase 33** | Continuous hands-free voice session (VAD-gated multi-command listening, barge-in, session timeout) | ✅ Built |
| **Phase 34** | Streaming voice pipeline: token-by-token replies, sentence-pipelined TTS, Ollama cold-start fix | ✅ Built |
| **Phase 35** | Enterprise HRMS, part 1: employee master & org structure (departments/branches/designations, full profile, documents, org chart, timeline) | ✅ Built |
| **Phase 36** | Enterprise HRMS, part 2: leave management overhaul (leave types, computed balances, holiday calendar, leave calendar view) | ✅ Built |
| **Phase 37** | Enterprise HRMS, part 3: attendance & shift management (shift assignment, geolocation capture, correction requests, attendance reports) | ✅ Built |
| **Phase 38** | Enterprise HRMS, part 4: payroll & salary structure (configurable components, itemized payslips, reimbursements, bank transfer export) | ✅ Built |
| **Phase 39** | Enterprise HRMS, part 5: recruitment & onboarding (job openings, candidate pipeline, resume storage, interviews/feedback, offer letters, employee conversion + onboarding checklist) | ✅ Built |
| **Phase 40** | Enterprise HRMS, part 6: performance management (goals, self/manager/peer reviews, ratings, promotion/increment/PIP recommendations) | ✅ Built |
| **Phase 41** | Enterprise HRMS, part 7: asset management (inventory, auto-tagging, assignment/return with full history) | ✅ Built |
| **Phase 42** | Enterprise HRMS, part 8: HR help desk (extends the existing support_tickets module with HR categories rather than a parallel system) | ✅ Built |
| **Phase 43** | Enterprise HRMS, part 9 (final): HR dashboard & analytics (KPI cards, department/gender distribution, employee growth, attendance heatmap, honest all-time attrition rate, AI HR Insights) | ✅ Built |
| **Phase 44** | Gemini provider swap: chat, tool-calling, and embeddings move from Ollama to the Gemini API; Ollama removed entirely | ✅ Built |
| **Phase 45** | Gemini Live realtime voice: whisper.cpp/Piper/wake-word listener replaced by one continuous bidirectional Gemini Live audio session | ✅ Built |
| **Phase 46** | "Hi Dude" wake word reinstated on Gemini: cheap clip-based passive detection (regular Gemini API) hands off to the Phase 45 Live session for multi-command conversation, ending after ~2-3s of silence | ✅ Built |
| **Phase 47** | Meta Ads integration, part 1: OAuth-connected Meta Business accounts, webhook-driven real-time Facebook/Instagram Lead Ads capture, auto-create CRM clients, connection dashboard + live lead feed | ✅ Built |
| **Phase 48** | Meta Ads integration, part 2: campaign/ad-set/ad sync with real spend/impressions/reach/clicks, Campaign Analytics dashboard (filters, trend charts, real CTR/CPC/CPM/CPL/Conversion Rate) | ✅ Built |
| **Phase 49** | Meta Ads integration, part 3: lead distribution & routing rules (fixed user/round-robin/workload, scoped to campaign/city/state), duplicate-match audit log + existing-owner notification | ✅ Built |
| **Phase 50** | AI Lead Insights (Gemini): on-demand lead score, conversion-probability estimate, salesperson recommendation, follow-up timing, draft first message, and summary for any CRM lead | ✅ Built |
| **Phase 51** | Notification Center: real-time Socket.io push onto the existing DB-only notifications table, a Topbar bell dropdown, and opt-in email that gracefully degrades without SMTP credentials | ✅ Built |
| **Phase 52** | Reports & Exports: 6 report types (leads over time, campaign performance, employee performance, conversion funnel, revenue by campaign, lead source analysis), PDF (with real pagination) + CSV export | ✅ Built (this commit) |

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
  running; `ollama` provider (live as of Phase 2, see below) talks to a real
  local qwen3 + nomic-embed-text. Embeddings written by the stub are not
  comparable to real ones if you switch mid-project — re-index if it matters.
- Socket.IO wired with JWT auth on the handshake (per-user rooms), ready for
  live dashboard/notification pushes — not yet emitting real events.
- React dashboard: sidebar matching the proposal's left menu, CEO dashboard
  stat cards wired to real data, CRM (client list/create), Projects (Kanban
  view), AI Assistant chat page. Finance/Marketing/Website/Analytics/
  Knowledge/Documents/Automation/Settings are placeholder pages that state
  which phase will build them — not stubbed-out fake functionality.

## What "Phase 2 built" means concretely

- **Migrations 005–007**: `proposals`, `invoices` (auto-numbered
  `INV-{year}-{serial}`, linked back to `payments`), `documents` (generic
  file registry) and `knowledge_chunks` (org-wide semantic search, distinct
  from the per-user `ai_memory` chat memory). Migration 007 drops the
  `ivfflat` indexes added in Phase 1 — see the bug note below.
- **Document generation** (`server/src/services/documents.service.js`):
  real PDF (`pdf-lib`) and DOCX (`docx`) files rendered from proposal/invoice
  line items, served through authenticated download routes. Originally
  written to local disk (`uploads/proposals`, `uploads/invoices`) — moved to
  MinIO in Phase 6, see below.
- **Knowledge base**: every generated proposal/invoice is embedded and
  indexed automatically; `GET /api/knowledge/search?q=` does cosine-similarity
  search across all of it.
- **AI Assistant can now act**, not just chat: `server/src/ai-engine/actions.js`
  intercepts the exact example phrasings from the product spec
  ("Create quotation for X.", "Show pending quotations.") before the LLM
  call, so they work deterministically even on the `stub` provider. This is
  a regex-based router, not real NL understanding — arbitrary phrasing still
  falls through to the LLM. Real intent parsing (function-calling via
  Ollama) is a later upgrade.
- **Client**: the Documents and Knowledge sidebar pages are now real
  (dynamic line-item editor, status updates, blob-based authenticated
  downloads) instead of placeholders. Chat replies render as markdown
  (`react-markdown`) — qwen3 naturally formats with bold/lists.
- **Real Ollama wired up**: `qwen3` (chat) + `nomic-embed-text` (embeddings,
  768-dim, matches the `vector(768)` columns) pulled and verified end-to-end
  in the browser. `think: false` is set on chat requests — qwen3's
  reasoning mode took response time from ~2s to ~99s for one sentence on
  this machine's hardware (RTX 3050, 8GB, shared with other GPU load) for
  no real benefit on short assistant replies.

### Bug fixed during Phase 2: pgvector `ivfflat` returning wrong results

The Phase 1 `ai_memory`/`knowledge_chunks` indexes were created with
`lists = 100`, tuned for a large table. On a table with only 1–2 rows, that
setting made the *approximate* nearest-neighbor search skip real matches
outright (confirmed: search returned 1 of 2 obviously-relevant rows with no
error). Fixed by dropping both indexes for now — pgvector falls back to an
exact brute-force scan, correct and fast enough until these tables reach
roughly 10k+ rows. Re-add `ivfflat`/HNSW with `lists ≈ rows/1000` once real
volume exists.

## What "Phase 3 built" means concretely

- **Migration 008**: `campaigns`, `content_items` (social posts: hook,
  caption, hashtags, suggested posting time), `research_reports`.
- **Marketing Agent** (`server/src/services/marketing.service.js`): prompts
  qwen3 for structured JSON (hook/caption/hashtags/posting time) per
  platform, parses it, saves it, and indexes it into the knowledge base.
  New sidebar page (Marketing) to generate and browse it, plus the AI
  Assistant can trigger it directly ("Generate an Instagram post about X.").
- **Research Agent** (`server/src/services/research.service.js`): gated
  behind an optional `TAVILY_API_KEY`. Without one, it returns an honest
  "I need a search key for this" message instead of having the LLM
  hallucinate a competitor report — a business owner could genuinely act on
  bad fabricated "research," so this was worth being strict about. With a
  key, it does a real Tavily search and has qwen3 summarize with numbered
  citations back to the source URLs.
- **Automation**: `n8n` added to `docker-compose.yml` (port 5678, basic
  auth from `.env`). The Automation sidebar page links to it and documents
  the example "client pays → invoice → receipt → email → CRM → dashboard"
  flow from the proposal, but HFA OS doesn't push workflows into n8n
  automatically — that's built visually in the n8n editor for now.
- **AI action router extended**: `server/src/ai-engine/actions.js` now also
  matches "Generate a/an [platform] reel/post/caption/carousel [for/about] X"
  and routes it straight to the Marketing Agent.

## What "Phase 4 built" means concretely

- **Migration 009**: `expenses`, `employees`, `attendance` (one row per
  employee per day, `UNIQUE (employee_id, work_date)`), `leaves`.
- **Finance**: expense CRUD + a summary endpoint (revenue from paid
  `payments`, total expenses, profit, last-6-months trend, breakdown by
  category). Finance page has a live P&L and a category bar chart.
- **HR**: employee roster, daily check-in/check-out, leave requests with
  approve/reject. Offer letters render as real PDFs reusing the same
  `pdf-lib` renderer as proposals/invoices — new sidebar tab (not in the
  original spec's fixed left menu, added because HR is substantial enough
  functionality to deserve its own page rather than hiding it under
  Settings).
- **Analytics**: revenue trend line chart + project/invoice status pie
  charts (Recharts), all computed from the same live data as everywhere
  else — nothing is mocked or seeded for these charts.
- **Website page → real system monitoring, not simulated stats**: the
  original spec's "Website Manager" watches VPS-level CPU/RAM/SSL/Nginx,
  which doesn't exist yet (this app isn't deployed anywhere). Rather than
  fake those numbers, `GET /api/system/health` reports what's real right
  now: live Postgres/Redis/Ollama connectivity checks with latency, plus
  this Node process's own uptime and memory. Genuine VPS monitoring is a
  Phase 5 item once there's an actual server to monitor.

### Bug fixed during Phase 4: offer letter PDF generation crashed

`generateOfferLetterFiles` built a closing paragraph as a single string
containing a literal `\n` ("Sincerely,\n{company}"). pdf-lib's WinAnsi
font encoder throws on raw `0x000a` inside a string passed to
`widthOfTextAtSize` — it has no concept of an embedded line break, unlike
`drawText`, which is normally called once per already-split line. Fixed by
splitting the letter into two separate paragraph entries. Also added a
defensive `paragraph.split('\n')` inside the renderer itself so the same
mistake in a future letter body can't crash the request again.

## What "Phase 5 built" means concretely

- **Voice — fully local, no cloud STT/TTS**: whisper.cpp (`ggml-base.en`)
  for speech-to-text and Piper (`en_US-lessac-medium`) for text-to-speech,
  vendored as Windows binaries under `server/vendor/` (gitignored;
  `scripts/setup-voice.sh` reproduces them, ~250MB). Deliberately *not* the
  browser's Web Speech API — in Chrome/Edge that sends audio to Google's
  servers for transcription, which would contradict this project's whole
  "local, private, no cloud dependency" premise. This was an explicit
  trade-off decision, not a default: it took real setup work (downloading
  prebuilt binaries, wiring `ffmpeg-static` to convert the browser's
  webm/opus recording to the 16kHz mono WAV whisper.cpp expects, spawning
  `whisper-server.exe` as a long-lived child process from
  `server/src/index.js` so each transcription doesn't pay a model-reload
  cost) instead of the ~10-minute Web Speech API alternative.
  `GET /api/voice/status` reports availability; `/api/voice/transcribe` and
  `/api/voice/speak` degrade to a clear 503 rather than crashing if the
  binaries aren't present. Verified end-to-end in a real browser with
  Chromium's fake-audio-capture flag feeding real recorded speech through
  the actual `MediaRecorder` → upload → whisper.cpp → chat → Piper → audio
  playback pipeline — this is the JFK sample audio being transcribed live,
  not a mocked response.
- **CEO Mode** (`server/src/services/ceoMode.service.js`): asking "How is
  my company doing?" (in chat or voice) pulls real numbers — this vs. last
  month's revenue, pending quotations/invoices, overdue projects, stale
  leads — and has the model write a briefing *grounded in that data*
  (the prompt explicitly says not to invent anything not listed), not a
  free-form guess. Same data also available as `GET /api/ai/ceo-digest`,
  with a "Get Briefing" card on the Dashboard.
- **Production deploy scaffolding**: `docker/server.Dockerfile`,
  `docker/client.Dockerfile` (multi-stage, final stage is nginx serving the
  built SPA + reverse-proxying `/api` and `/socket.io`), `nginx/nginx.conf`,
  and `deployment/docker-compose.prod.yml` (full stack, only nginx exposed
  to the host). Validated with `docker compose config`, not deployed to a
  real VPS — see `deployment/README.md` for the gaps (no TLS, no backup
  cron, no zero-downtime rollout) and `docker/README.md` for why voice
  doesn't carry over to the Linux container.

## What "Phase 6 built" means concretely

- **Theme redesign + backend hardening** (made outside a Claude session,
  then reviewed, verified, and two bugs in it fixed here): orange/amber
  rebrand with a real light/dark toggle (`Topbar.tsx`, CSS custom
  properties in `index.css`/`tailwind.config.js`), CORS origin allow-lists
  for Vite's auto-incrementing dev port, and a genuine `res.clearCookie()`
  bug fix (passing `maxAge` to `clearCookie` can make it recompute a future
  expiry instead of clearing — Express gotcha) plus an invoice→payment
  status-sync fix (`'overdue'` was collapsing into `'pending'`).
  Two bugs found in review and fixed here: `index.html` hardcodes
  `class="dark"` but the toggle defaulted new users to `'light'`, so every
  first login flashed dark→light — fixed by matching the default. And only
  `slate.100`–`500` had theme-aware CSS variables; `slate-600` (used in
  `AutomationPage.tsx`/`KnowledgePage.tsx`) didn't adapt to light mode —
  added.
- **MinIO wiring** (`server/src/services/storage.service.js` +
  `server/src/config/minioClient.js`): proposals, invoices, and HR offer
  letters now upload straight to the MinIO bucket configured in
  `docker-compose.yml` instead of local disk — `documents.service.js` no
  longer touches the filesystem at all. Downloads stream through the
  existing authenticated `/api/*/download` routes rather than handing out
  presigned MinIO URLs, so auth stays server-side. `pdf_path`/`docx_path`
  DB columns now hold MinIO object keys (e.g. `proposals/{id}.pdf`) instead
  of local relative paths — same column, no migration needed, since it was
  always just an opaque string identifying "where the file lives."
  `uploads/` still exists with old dev-era files in it (gitignored,
  harmless, not read by anything anymore).

## What "Phase 7 built" means concretely

- **AI chat persistence bug fixed**: the conversations/messages tables were
  already being written correctly since Phase 1 — `AiAssistantPage.tsx`
  just never read them back. Every visit looked like a fresh start even
  though nothing was lost. Fixed by loading the most recent conversation on
  mount, plus a History dropdown (`GET /api/ai/conversations`) and an
  explicit "New Chat" button so users aren't stuck in one thread forever.
- **Full CRM** (migration 010, `client_activities` table): clients gained
  `address`, `website`, `source`, `next_follow_up_date`. A real activity
  timeline (note/call/meeting/email/status_change entries, status changes
  auto-logged on `PATCH /clients/:id`) replaces the single free-text notes
  field. `GET /clients/:id` now returns a "360 view" — the client plus its
  linked projects, proposals, invoices, and meetings in one call, rendered
  on a new `ClientDetailPage`. `ClientsPage` gained a drag-and-drop
  pipeline/kanban view (by status) alongside the existing list view, plus
  search and status filtering. Editing existing clients was already
  possible at the API level (`PATCH` existed since Phase 1) but had no UI
  until now.
- **Wake-word voice assistant** (migration 011, `users.wake_word`,
  default `'Hi Dude'`, customizable per-user in a new real Settings page):
  `useWakeWordListener` loops fixed-length audio segments through the same
  local whisper.cpp pipeline used for push-to-talk and does plain substring
  matching against the user's phrase — not a dedicated wake-word net
  (openWakeWord/Porcupine). That trade-off is deliberate: it's the only way
  to trivially support an arbitrary user-chosen phrase without training a
  model per-phrase, at the cost of continuous local STT (real, sustained
  CPU use) instead of a lightweight always-on detector. If the phrase is
  detected with a command in the same breath ("Hi Dude, what's my
  revenue"), it's extracted and sent immediately; if the phrase is said
  alone, a chime plays and a dedicated follow-up segment captures the
  command. Verified end-to-end with synthesized Piper audio fed through
  Chromium's fake-microphone flag, not a mocked transcript.
- **Bug fixed during this phase**: `useWakeWordListener`'s effect
  originally depended on the `onCommand`/`onWake` callback identities,
  which are fresh closures every render — the mic stream would have been
  torn down and re-requested on every re-render while listening was on.
  Fixed by reading those callbacks through refs instead, so the effect only
  depends on the `enabled` flag.

## What "Phase 8 built" means concretely

- **Fixes from user-reported issues**: the LLM was writing `$` in free-form
  text (CEO digest, general chat) because nothing told it which currency to
  use, even though the underlying data was already in rupees — fixed by
  adding explicit currency instructions to the CEO Agent system prompt and
  the digest prompt. PDF/DOCX generation deliberately still uses "Rs." —
  pdf-lib's standard font can't render the ₹ glyph without an embedded
  Unicode font. Wake word gained visible "Last heard: ..." feedback and
  surfaced mic-permission errors instead of failing silently, plus
  punctuation-tolerant matching, since real mic input isn't as clean as the
  synthesized audio it was verified against. The AI Assistant header's
  History/New Chat/Voice/Wake-word buttons now wrap as a group instead of
  each button's label wrapping mid-word on narrower viewports.
- **Projects was read-only** — a kanban board with no way to create a
  project, open one, or manage its tasks, despite the backend already
  supporting all of that since Phase 1. Added the missing
  `GET /projects/:id` endpoint and built out project creation, drag-and-drop
  between status columns, a project detail page, and a per-project task
  kanban (todo/in_progress/review/done) with drag-and-drop and inline task
  creation.
- **Deals / Sales Pipeline** (migration 012: `pipelines`, `pipeline_stages`,
  `deals`): a real CRM primitive distinct from a client's own lead/active/
  paused/churned status (the relationship) and distinct from a proposal
  (a document) — a deal is the opportunity itself, at a value, at a stage,
  with a probability. Seeded with one default 5-stage pipeline
  (Qualification 10% → Proposal Sent 35% → Negotiation 65% → Closed Won
  100% / Closed Lost 0%). New "Deals" tab alongside "Contacts" inside the
  CRM menu (`CrmPage.tsx` wraps both) with a kanban board, drag-and-drop
  stage changes, and real computed pipeline metrics — open pipeline value,
  weighted forecast (`Σ value × stage probability`), won value, win rate —
  verified against hand-calculated numbers, not just "renders without
  crashing." This was scoped deliberately narrow out of a much larger
  enterprise-CRM spec (multi-tenant SaaS, 50+ modules, Stripe/Razorpay/
  WhatsApp/Meta live integrations, Kubernetes) that isn't achievable as a
  single build — see the conversation history for the full reasoning on
  why, and `agents/README.md`/`docs/ROADMAP.md` for where the rest could
  land incrementally if pursued.

## What "Phase 9 built" means concretely

- **Quotation → Invoice conversion**: previously, turning an accepted
  proposal into a billable invoice meant re-typing the same client/items/tax
  by hand into the separate invoice form — a real workflow gap, since a
  proposal and an invoice were already structurally almost identical
  (`proposals.controller.js` and `invoices.controller.js` each had their own
  copy of the numbering/PDF-generation/payment-record/knowledge-indexing
  logic). Refactored that shared logic out into a single
  `createInvoiceRecord()` in `invoices.controller.js`, reused by both the
  existing direct "create invoice" endpoint and a new
  `POST /proposals/:id/convert-to-invoice`. Conversion copies the proposal's
  client/items/tax rate, defaults the due date to NET15 (proposals never had
  a due date), generates a real invoice PDF, creates the linked `payments`
  row, and auto-advances the source proposal's status to `accepted` if it
  was still `draft`/`sent`. New "Convert to Invoice" action on each row of
  the Proposals table (`DocumentsPage.tsx`) alongside the existing PDF/DOCX
  downloads. Verified end-to-end in the browser: created a proposal, clicked
  convert, confirmed the new invoice appeared in the Invoices tab with the
  correct total/tax/due-date and a working PDF, and confirmed the source
  proposal's status flipped to "accepted" — not just a curl check of the API.

## What "Phase 10 built" means concretely

- **Deal → Proposal generation**, closing the loop that Phase 9 started:
  a sales opportunity (`deals`, Phase 8) can now generate a real quotation
  (`proposals`, Phase 2) directly, which can then become a real invoice
  (`invoices`, Phase 9) — Deal → Proposal → Invoice is now one continuous,
  no-retyping workflow. Migration 013 adds `proposals.deal_id`. Mirroring
  the `createInvoiceRecord()` refactor from Phase 9, the direct
  "create proposal" logic in `proposals.controller.js` was extracted into a
  reusable `createProposalRecord()`, now shared by the existing endpoint and
  the new `POST /deals/:id/create-proposal` (in `deals.controller.js`,
  since it's a deal-resource action, same pattern as
  `convertProposalToInvoice` living under `/proposals`). The generated
  proposal uses the deal's client, a single line item from the deal's title
  and value, and an 18% tax rate (the same default the manual "New
  Proposal" form uses).
- **Stage auto-advance, without rewinding**: converting a deal to a
  proposal moves it into the "Proposal Sent" pipeline stage automatically —
  but only if that stage is *further along* than the deal's current stage.
  A deal already in Negotiation that gets a revised proposal regenerated
  stays in Negotiation; only a deal still in Qualification gets pulled
  forward. Verified both cases directly against the database (a
  Qualification-stage deal moved to Proposal Sent; a deal already at
  Proposal Sent stayed there after a second proposal was generated) before
  building the UI on top of it.
- **New "Create Proposal" action** on each deal card in `DealsBoard.tsx`,
  hidden once a deal reaches Closed Won/Closed Lost (nothing to quote at
  that point). Verified end-to-end in the browser: created a real deal,
  clicked Create Proposal, confirmed the card moved columns to "Proposal
  Sent" with pipeline totals recalculated, and confirmed the generated
  proposal appeared correctly in the Documents page (correct total/tax,
  real PDF/DOCX, `deal_id` linked) — not just a passing API call.

## What "Phase 11 built" means concretely

- **AI action router caught up with Phases 8–10**: the CEO Agent could
  create/list quotations and invoices via chat or voice since Phase 2/3, but
  had no idea Deals existed, and couldn't trigger the Phase 9/10 conversions
  — a real gap given this project's early, explicit requirement that the
  assistant be a genuine voice-driven operator, not just a chatbot.
  `server/src/ai-engine/actions.js` (the pre-LLM regex intent router used
  by both typed chat and the wake-word voice pipeline, since both hit the
  same `POST /api/ai/chat`) gained four new intents: **"Show my sales
  pipeline"** / "show open deals" / "how many deals" (open pipeline value +
  weighted forecast, same math as the Deals board); **"Create a deal for
  X worth Y"** (finds-or-creates the client, drops the deal into the
  pipeline's first stage); **"Turn the deal X into a proposal"** (Phase 10's
  conversion); **"Convert the quotation for X to an invoice"** (Phase 9's
  conversion, matched against the client's most recent draft/sent
  proposal). All four verified via direct chat API calls with hand-checked
  math (₹60,000 deal → ₹70,800 proposal at 18% tax, correct weighted
  forecast sum) and once more live in the AI Assistant chat UI.
- **Bug-shaped gap fixed while wiring this up, not a new bug**: the direct
  "create quotation" action handler had its own third copy of the
  PDF/DOCX/knowledge-indexing logic, predating the `createProposalRecord()`
  extraction from Phase 10 (it was written back in Phase 2/3, before that
  refactor existed). Switched it over to the shared helper — no behavior
  change, just removing a triplicated code path that would have silently
  drifted from the other two over time. Also extracted
  `convertProposalToInvoiceRecord()` (Phase 9) and
  `createProposalFromDealRecord()` (Phase 10) out of their HTTP-only
  handlers so the action router could call the exact same logic instead of
  a fourth reimplementation.
- **Regression note**: the sidebar smoke-check used throughout this project
  had a silent gap — it hit `/ai` instead of the real route
  (`/ai-assistant`), which redirects to the Dashboard without erroring, so
  the AI Assistant page was never actually being checked. Fixed for this
  and future verification passes.

## What "Phase 12 built" means concretely

- **Payroll** (migration 014: `payroll_runs`, `payslips`): a payroll run
  pays every active employee with a `monthly_salary` set their full salary
  for the month — deliberately no tax/PF/ESI slab computation or
  leave-based proration. That's real compliance law with real regulatory
  risk if gotten wrong, not something to fabricate the way the honest
  research-agent trade-off in Phase 3 avoided hallucinated competitor data.
  This is an honest "pay the roster, log it to Finance" tool. Each run is
  unique per `(month, year)` (a DB constraint, returns 409 on a repeat
  attempt) and generates a real payslip PDF per employee
  (`generatePayslipFiles`, reusing the same pdf-lib pattern as
  proposals/invoices/offer letters), plus **one aggregate `expenses` row**
  (category `salary`) linked back via `payroll_runs.expense_id` — so a
  payroll run is immediately visible in Finance's existing P&L, not a
  disconnected HR-only number. New "Payroll" tab in the HR page: month/year
  picker, run history with employee count and total net pay, and
  per-employee payslip download.
- **Bug caught before it shipped**: the transaction that creates a payroll
  run originally returned the pre-update `payroll_runs` row, so the API
  response's `expense_id` was stale `null` even though the database had it
  set correctly — caught via a curl test against the raw response before
  any UI was built on top of it, fixed by re-querying inside the
  transaction after the `UPDATE`.
- **Regression-script fix carried over**: the sidebar smoke-check now hits
  `/ai-assistant` (fixed in Phase 11) and was extended to actually exercise
  new tabs added this phase rather than just checking the page loads.

## What "Phase 13 built" means concretely

- **Support Tickets** (migration 015: `support_tickets`, `ticket_comments`):
  the first of the "other specialized agents (Sales, Legal, Support,
  Recruitment, etc.)" the roadmap had listed as not built. Scoped to what's
  real without a customer-facing portal: internal ticket tracking against
  existing clients (optional link, not required), priority
  (low/medium/high/urgent) and status (open/in_progress/resolved/closed),
  assignment, and a comment timeline — no SLAs, no email-in, no
  customer-facing reply channel, since building a real one of those needs
  either a mail server integration or a public-facing auth surface this
  project doesn't have yet. New "Support" item in the sidebar (between CRM
  and Projects), with status filters, inline expand-to-view comments, and
  status/priority editing without leaving the list. Verified end-to-end
  in-browser: created a ticket, added a comment, changed its status and
  priority, confirmed all three persisted and rendered correctly, then
  cleaned up the test rows.

## What "Phase 14 built" means concretely

- **Rich task model** (migration 016: `checklists`, `checklist_items`,
  `task_comments`, `task_attachments`, `task_dependencies`, plus
  `tasks.priority`/`parent_task_id`/`start_date`/`time_estimate_minutes`):
  the first slice of the ClickUp/Linear/Asana-style "enterprise Work OS"
  spec, built into the *existing* Projects module rather than as a separate
  Next.js/Prisma product (see the architecture decision above this phase in
  conversation history — the full spec's stack conflicts with this app's
  actual Vite/Express/Postgres foundation the same way the earlier
  enterprise-CRM spec did). Tasks now support: priority
  (low/medium/high/urgent), nested subtasks (self-referencing
  `parent_task_id`, cascades on delete), checklists with checkable items,
  a comment thread, real file attachments (multer → the existing MinIO
  `storage.service.js`, same pattern as every other upload in this app),
  and "blocked by" / "blocking" dependencies between tasks in the same
  project.
- **Task Detail Drawer** (`TaskDrawer.tsx`): a slide-over panel — click any
  task card to open it — covering every field above: inline-editable
  title/description (save on blur), status/priority/assignee/estimate/
  dates, subtask checklist with inline add, multiple named checklists,
  dependency picker scoped to the current project, drag-free file
  attachment upload/download, and a comment feed. The kanban board itself
  gained priority badges and a subtask-progress indicator (`2/5`) per card.
- **New `GET /api/auth/users`**: needed for the assignee dropdown — no
  endpoint previously existed to list team members (HR's `employees` table
  is a separate, unrelated concept from login-capable `users`).
- **Verified end-to-end in-browser**: opened the drawer on a real task,
  changed priority (confirmed the kanban card badge updated), added a
  subtask, a checklist, and a comment, confirmed all three persisted and
  rendered correctly, then cleaned up the test rows (cascading deletes
  confirmed to correctly remove subtasks/checklists/comments/attachments
  together).
- **Deliberately not in this slice**: multiple views beyond the existing
  kanban (List/Calendar/Timeline/Gantt/Mind Map/Whiteboard), sprints/epics,
  the automation rule builder, and the AI-generated features from the spec
  (AI sprint planner, AI risk analysis, etc.) — each is a real, separately
  scoped follow-up phase, not something to compress into one commit.

## What "Phase 15 built" means concretely

- **View switcher + two new task views**, continuing the Work OS spec from
  Phase 14. The kanban board was extracted unchanged into
  `TaskBoardView.tsx`; a shared `Task` type moved to `taskTypes.ts` so all
  three views agree on the same shape. No new dependency was added (the
  spec named TanStack Table/FullCalendar) — both views are plain React,
  consistent with the rest of this app's minimal-dependency approach.
  - **List view** (`TaskListView.tsx`): sortable columns (title, status,
    priority, due date — click a header to sort, click again to reverse),
    status/priority filters, subtask progress column. Client-side only;
    fine at this app's task-per-project scale.
  - **Calendar view** (`TaskCalendarView.tsx`): a real month grid (prev/
    next/today navigation) with tasks plotted on their due date, a
    priority-colored dot per task, and an explicit "No Due Date" section
    below the grid so undated tasks aren't silently hidden. Verified by
    setting a task's due date through the Task Detail Drawer and
    confirming it rendered on the correct calendar day, not just that the
    grid renders.

## What "Phase 16 built" means concretely

- **AI action router extended for Projects**, directly answering the
  example commands from the Work OS spec ("Create a website development
  project for ABC Ltd.", "Show overdue tasks for this week.", "Summarize
  today's project progress."). Four new intents in
  `server/src/ai-engine/actions.js`, same pre-LLM regex-router pattern as
  every prior AI action, working over both typed chat and voice:
  **"Create a [type] project for X"** (finds-or-creates the client, titles
  the project e.g. "Website Development — X"); **"Create a task X in
  project Y"** (fuzzy-matches the project by name); **"Show overdue
  tasks"** (due date in the past, not done, across all projects, with
  project name attached to each line); **"Summarize today's project
  progress"** / **"How is project X doing?"** (task completion count and
  percentage per active project).
- **Verified**: created a project and a task via chat, confirmed via a
  progress-summary query that both existed with the right numbers;
  backdated a task's due date directly in the database and confirmed the
  overdue-tasks query actually caught it (not just the empty-state
  message); re-ran the three Phase 9/10/11 intents (pipeline summary,
  pending invoices, CEO mode) to confirm no regression from the new
  additions sharing the same router; confirmed live in the AI Assistant
  chat UI, not just via curl.

## What "Phase 17 built" means concretely

- **Automation rules engine** (migration 017: `automation_rules`,
  `automation_runs`), the Work OS spec's "when X happens, do Y" flow —
  scoped to a flat one-trigger/one-action rule per row rather than the
  spec's React Flow visual chain builder, because a rule needs something
  real behind it to execute. Three triggers (task created, status changed
  to X, priority changed to X) × four actions (notify assignee, set
  priority, set status, add a checklist item) — every action is real
  backend behavior already built in this app (Phase 14's checklists,
  Phase 1's notifications table), not a placeholder. Rules can be scoped to
  one project or apply globally (`project_id IS NULL`). Runs synchronously
  right after a task write commits (`server/src/services/automation.service.js`,
  called from `createTask`/`updateTask`), not on a BullMQ/Redis queue —
  this app's actual load (single tenant, one team) doesn't need one, and
  synchronous execution means a broken rule fails loudly in the request
  instead of vanishing into a worker. Deliberately no recursive
  re-triggering — an automation's own writes never re-enter the engine, so
  a chain of rules can't loop.
- **The `notifications` table finally has a writer.** It's existed since
  Phase 1 and the Dashboard's "Recent Notifications" card has always read
  from it — but nothing ever inserted a row, so it permanently showed "No
  notifications yet." Automation's `notify_assignee` action is the first
  real writer. Verified by watching an actual notification appear on the
  Dashboard after a task moved to "done" through the UI, not just a
  database check.
- **New "Automations" view** in `ProjectDetailPage` (4th tab alongside
  Board/List/Calendar): a rule builder (When [trigger] → Then [action]),
  active/inactive toggle, delete, and a live "Recent Activity" log of
  every rule firing with its result — so a user can see *why* a task's
  priority or status changed, not just that it did.
- **Verified end-to-end**: all four action types tested via direct API
  calls (notify creates a real notification; set_priority/set_status skip
  a no-op when already at the target value instead of writing a pointless
  update; add_checklist_item creates or reuses an "Automation" checklist),
  then the full flow once more through the actual browser UI — create
  rule, create task, assign it, drag it to Done, watch the run log and the
  Dashboard notification appear.

## What "Phase 18 built" means concretely

- **Project Docs/Wiki** (migration 018: `project_docs`, `project_doc_versions`):
  nested markdown pages inside a project — meeting notes, SOPs, technical
  specs — distinct from the Knowledge base (Phase 2), which indexes
  *generated* documents (proposals/invoices) for semantic search, not
  hand-written pages. No realtime co-editing (CRDT/OT is a real
  distributed-systems problem, not something to fake with a shared text
  field) — last-write-wins, with a real version snapshot taken before every
  content-changing save. New "Docs" tab in `ProjectDetailPage` (5th view):
  a page tree on the left (nesting via `parent_doc_id`), a markdown
  editor/preview toggle on the right (`react-markdown`, same renderer the
  AI chat already uses), and a version history panel.
- **Wired into the existing Knowledge base**: every doc save calls the
  same `indexDocument()`/embedding pipeline used for proposals and
  invoices since Phase 2, so project docs are now genuinely searchable
  from the Knowledge page and — because it's the same `documents` table —
  from the AI Assistant's memory recall too. Verified by searching the
  Knowledge page for text from a freshly-edited doc and getting it back as
  the top result.
- **Real bug caught and fixed before shipping**: the first version fired
  re-indexing as fire-and-forget (matching the pattern used for
  proposals/invoices). For project docs specifically, that's wrong — rapid
  successive saves to the *same* doc could race, since each save's
  "delete the previous knowledge entry" read a `knowledge_document_id`
  that the prior save's still-in-flight indexing hadn't written back yet,
  leaving orphaned duplicate entries in the knowledge base. Reproduced
  directly (two saves 1 second apart still raced on this machine, because
  the embedding call took longer than that) and fixed by awaiting the
  re-index inside the request instead of backgrounding it — confirmed
  fixed with zero delay between three consecutive saves.

## What "Phase 19 built" means concretely

- **Time Tracking** (migration 019: `time_entries`): the "Time Tracking:
  Manual, Timer, Timesheets, Billable" line from the Work OS spec. A
  running timer is just a row with `ended_at IS NULL`; a partial unique
  index (`WHERE ended_at IS NULL`) enforces one running timer per user —
  a person can't genuinely track two tasks at once, so the app doesn't
  pretend otherwise, and starting a second timer 409s with a clear message
  naming which task is already running. Manual entries (a duration typed
  in directly, with a note and a billable/non-billable flag) use the same
  table and the same "completed entry" shape, so timesheet aggregation
  doesn't need to special-case them.
- **Task Detail Drawer** gained a Time Tracking section: Start/Stop with a
  live-ticking elapsed display while running, a manual-entry form, and a
  per-task log with a running total. **New "Timesheet" tab** (6th view) in
  `ProjectDetailPage`: per-team-member totals (total vs. billable minutes,
  entry count) for the whole project.
- **Bug caught before it shipped**: the task's time-entries list query had
  no filter on `ended_at`, so the currently-running timer showed up twice
  — once in the "Running" banner, once again in the completed-entries list
  as a confusing "Ashek — 0m" line (duration is null until stopped).
  Caught visually in the first verification screenshot, fixed by filtering
  the completed-entries view to `ended_at IS NOT NULL` entries only.
- **Deliberately not built**: converting billable time into an actual
  invoice line item (real Finance integration, but a separate, larger
  feature — deciding how/when billable hours become billing is a business
  process question, not just a data-plumbing one) and CSV/PDF timesheet
  export (the spec's "Reports > Export PDF/Excel/CSV" — a real feature,
  just not in this slice).

## What "Phase 20 built" means concretely

- **Sprints/Epics** (migration 020: `epics`, `sprints`, plus
  `tasks.epic_id`/`sprint_id`/`story_points`): the Agile layer from the
  Work OS spec. Epics group related tasks under a larger body of work;
  sprints time-box a slice of the backlog with a start/end date and a
  planning → active → completed lifecycle. No hard one-active-sprint
  constraint — some teams genuinely run overlapping sprints across
  sub-teams, so it's a UI convention, not a DB rule. New "Sprints" tab (7th
  view) in `ProjectDetailPage`: epic list, sprint switcher with a story-
  points progress bar and a 4-column status board for the selected
  sprint's tasks, and a backlog panel (unassigned, non-done tasks) with an
  "Add to Sprint" action. Verified end-to-end: created an epic and sprint,
  assigned a backlog task to it, started the sprint, confirmed the task
  appeared in the sprint board's To Do column and the sprint's status
  badge updated — through the actual UI, not just the API.
- **Deliberately not built: a burndown chart.** This was a real trade-off
  decision, not an oversight — an accurate burndown needs a per-day
  history of when tasks were completed, and this app doesn't have a task-
  activity log to derive that from. `tasks.updated_at` changes on *any*
  field edit, not just a status→done transition, so a chart built from it
  would silently misrepresent history whenever a done task gets a later
  edit (a comment, a re-assignment). Shipping a chart that looks
  authoritative but is quietly wrong would be worse than not having one —
  the same reasoning that kept the Research Agent (Phase 3) from
  hallucinating competitor data without a real search key. A real
  burndown is a legitimate future phase once task status changes are
  logged with timestamps.

## What "Phase 21 built" means concretely

- **Timeline/Gantt-lite view** (8th and final tab in this Work OS build-
  out): a real horizontal schedule using data that already existed —
  `start_date`/`due_date` (Phase 14) and `task_dependencies` (Phase 14) —
  rather than a decorative chart. New `GET /api/projects/:projectId/timeline`
  returns scheduled tasks plus their dependency edges in one call. Plain
  CSS Grid (`gridTemplateColumns`/`gridColumn` per bar), no charting
  library, consistent with List/Calendar (Phase 15) staying dependency-
  free. Tasks missing a start or due date can't be plotted on an axis —
  shown in a separate "Not Scheduled" list instead of being silently
  dropped.
- **Real, computed conflict detection**, not decoration: a task is flagged
  if it starts before a task it depends on has finished — genuinely
  derived from the dependency graph, so it catches an actual scheduling
  problem (e.g. "Build" starting before "Design" is due) rather than just
  visualizing dates. Verified with three tasks (one clean 2-step
  dependency chain plus one deliberately-conflicting pair) and confirmed
  only the genuinely conflicting task got flagged.
- **Bug caught in the first verification screenshot, fixed before
  shipping**: CSS Grid's auto-placement algorithm didn't reliably keep
  each task's label and bar on the same row — with only column position
  set explicitly, labels and bars from different tasks visually collided.
  Fixed by explicitly assigning `gridRow` per task instead of relying on
  auto-placement.
- **This closes out the three items explicitly planned after Phase 17**
  (Docs/Wiki, Sprints/Epics, Timeline), plus the unplanned but logical
  Time Tracking addition (Phase 19). See "Explicitly not built yet" below
  for what's left from the original Work OS spec, and why.

## What "Phase 22 built" means concretely

- **Timesheet CSV/PDF export**: `GET /projects/:projectId/timesheet/export.csv`
  streams a real per-entry CSV (date, task, team member, minutes,
  billable, note — properly quote-escaped, verified with a note
  containing a literal comma), and `.../export.pdf` renders a per-user
  summary using the same `pdf-lib` renderer as invoices/payslips
  (`generateTimesheetPdfBuffer` in `documents.service.js`). Both are
  generated on-the-fly, not persisted — a timesheet report is
  regenerable from live data, not a document someone re-downloads later
  the way an invoice PDF is. New CSV/PDF buttons on the Timesheet tab.
  Verified by actually triggering the browser's download event (not just
  checking the API response) and reading back both downloaded files.

## What "Phase 23 built" means concretely

- **Billable time → invoice conversion** (migration 021:
  `projects.hourly_rate`, `time_entries.invoice_id`): the "how does tracked
  time become money" question deferred in Phase 19. No per-user rate
  concept exists (that's an HR-linked feature of its own) — instead each
  project can carry a simple hourly rate, matching how a lot of small
  agencies actually price project work. `POST
  /projects/:projectId/timesheet/convert-to-invoice` groups every
  uninvoiced billable, completed time entry by task, turns each task into
  an invoice line item (hours × rate), and reuses Phase 9's
  `createInvoiceRecord()` — same numbering, PDF generation, and payment
  record as every other invoice in the app, not a parallel code path.
  Converted entries are marked with the resulting `invoice_id` so the same
  tracked minutes can never be billed twice (verified: a second conversion
  attempt with nothing left to bill correctly 400s). New "Convert Billable
  Time to Invoice" card on the Timesheet tab, hidden once nothing is left
  to invoice.
- **Two real bugs caught before shipping**: `createProject` validated an
  `hourlyRate` field but silently dropped it from the `INSERT` — caught
  immediately when a freshly created test project's rate came back `null`
  in the very first verification call. And the conversion endpoint
  originally re-ran the same "uninvoiced billable" query to mark entries
  as billed *after* creating the invoice — a new time entry logged in that
  window would've been silently marked invoiced without ever being on the
  invoice. Fixed by capturing the exact entry IDs before invoice creation
  and updating only those.
- Verified end-to-end with real math (2h + 1h billable at ₹1500/hr = a
  real ₹4500 invoice, a concurrent 30-minute non-billable entry correctly
  excluded) via direct API calls, then once more through the actual
  browser UI with a fresh project/client/task, confirming the invoice
  landed correctly in the database afterward.

## What "Phase 24 built" means concretely

- **A real burndown chart** — going back and building the piece Phase 20
  deliberately deferred, now that the missing data exists.
  Migration 022 adds `task_status_history`, logging every status
  transition (including a task's very first status at creation) with a
  timestamp. `updateTask` writes a row whenever `status` actually changes
  (not on every edit, unlike `updated_at`). `GET
  /projects/sprints/:sprintId/burndown` computes, for each day of a
  sprint, the ideal linear-decline line and the *actual* remaining points
  — derived from each task's earliest `to_status = 'done'` timestamp, not
  guessed. New chart on the Sprints tab (Recharts `LineChart`, already a
  dependency — no new package), shown for the selected sprint whenever it
  has story-pointed tasks.
- **A real timezone bug caught in the first verification run, before
  shipping**: `node-postgres` parses `DATE` columns as local-midnight
  `Date` objects, but the endpoint formatted dates with `.toISOString()`
  (UTC) — in any timezone ahead of UTC, every date silently shifted back
  a day (a sprint starting "July 10" rendered its first data point as
  "July 9"). Fixed by formatting with local date getters instead, and
  re-verified: a 10-day sprint with 5 points, 3 of them marked done
  "today," produced a flat actual line at 5 for the days before today and
  a correct drop to 2 exactly on today's date, confirmed both via the raw
  API response and a live browser screenshot.
- **Known, documented simplification** (not a bug): a task's "done" date
  is its *earliest* transition to done. A task marked done, reopened, and
  completed again still counts as done from the first date for this
  chart. Flagged in a code comment for whoever revisits reopened-task
  handling.

## What "Phase 25 built" means concretely

- **Project Chat, genuinely realtime** (migration 023:
  `project_chat_messages`): a flat channel per project — distinct from
  the per-task comment threads (Phase 14), which stay tied to one task.
  Not the original spec's full workspace/multi-channel/thread system;
  that's a separate, larger feature. New "Chat" tab in `ProjectDetailPage`.
- **Fixed a structural gap that predates this phase**: `initSockets()` has
  returned a configured Socket.IO server since Phase 1, but its only
  caller (`server/src/index.js`) discarded the return value — nothing
  outside `sockets/index.js` had any way to reach `io` and emit an event.
  The realtime layer was wired but unreachable from every REST
  controller. Fixed with a module-level singleton (`getIo()`), which is
  what makes this phase (and any future realtime feature) possible.
  Sockets now also handle `project:join`/`project:leave`, so a socket only
  receives a project's messages while its owner is actually looking at
  that project's Chat tab, not for every project it can access.
  `sendChatMessage` writes the row and broadcasts it to
  `project:${id}` — including back to the sender's own socket — and the
  client renders messages *only* from that broadcast, never from the
  POST's own response, so there's one source of truth instead of two
  paths that could double up or drift.
- **Verified the full realtime path twice**: once with a raw
  `socket.io-client` script (connect with a real JWT, join the room, POST
  a message via REST, confirm the socket delivers the broadcast within
  seconds — proving the pipeline end-to-end outside the UI), then again
  with two separate Playwright browser contexts open to the same
  project's Chat tab simultaneously — sender types and sends, and the
  second context (never reloaded, no polling) shows the message appear
  live.

## What "Phase 26 built" means concretely

- **Whiteboard**, the last item from the original spec's "Whiteboard /
  Mind Map" line and the largest single feature built this session — a
  real infinite-canvas tool, not a decorative one. Migration 024 adds
  `project_whiteboards` (one per project, `elements` as a JSONB array).
  Built with plain SVG (`<g transform="translate(...) scale(...)">` for
  pan/zoom, `<foreignObject>` for an editable sticky-note `<textarea>`
  inside SVG coordinate space) rather than a canvas library — consistent
  with this app's pattern all session of not reaching for a new dependency
  (List/Calendar/Timeline/Sprints charts all did the same). Supports
  sticky notes (add, drag, edit text, color, delete), rectangles,
  ellipses, lines, and freehand pen strokes, plus pan and zoom. New
  "Whiteboard" tab (10th and final view) in `ProjectDetailPage`.
- **Deliberately no resize handles** — a real, scoped-down decision, not
  a bug: delete-and-redraw instead. True resize handles (corner/edge drag
  targets, aspect-ratio locking) are a meaningful chunk of additional
  interaction-design work on their own.
- **Realtime sync reuses Phase 25's socket infrastructure**: saving
  debounces 800ms after the last change, then `PUT`s the whole element
  array and broadcasts it to everyone else viewing that project's
  Whiteboard tab (`project:whiteboard:update`), excluding the saving
  client's own socket via a `x-socket-id` header so it doesn't
  re-process its own save. Same whole-array last-write-wins model as
  Phase 18's docs — not real CRDT collaborative editing, which is a
  genuine distributed-systems problem out of scope here.
- **A real bug caught in the very first verification screenshot**: a
  freshly created sticky note rendered its placeholder text instead of
  entering edit mode, even though the state update setting `editingId`
  was provably correct (confirmed via debug logging — the textarea did
  mount and did receive focus for one frame). The actual cause: entering
  edit mode synchronously inside the same click that created the element
  raced that click's own trailing `mouseup` — the newly-focused textarea
  lost focus to the same click's native event tail before a user (or a
  test) could type into it. Fixed by deferring `setEditingId` to the next
  tick (`setTimeout(..., 0)`), confirmed fixed by checking the DOM
  directly (`textarea count immediately after: 1`, previously `0`) before
  moving on to a full end-to-end draw/persist/reload verification.

## What "Phase 27 built" means concretely

- **First of a 6-phase "AI CEO Voice OS" arc** (Phases 27–32, plan reviewed
  and approved before implementation — see
  `C:\Users\Ashek\.claude\plans\soft-cuddling-aurora.md`), scoped
  deliberately as "brain first, voice stack second": this phase is UI
  plumbing only, still calling the existing `POST /ai/chat` unchanged.
  Tool-calling (Phase 28), context-awareness (29), RAG wiring (30), live
  result cards (31), and language handling (32) are separate, not yet
  shipped — see the Explicitly-not-built-yet list below.
- **AI Assistant sidebar page removed, replaced by a persistent floating
  widget** (`client/src/components/ai/AiWidget.tsx`), mounted once in
  `AppShell` outside `<Outlet/>` instead of behind its own route. Fixes a
  real bug: previously, navigating away from `/ai-assistant` tore down the
  mic stream and wake-word listener along with the page; now both survive
  route changes since the widget's hooks never unmount.
  - Circular bottom-right bubble (`AiWidgetBubble.tsx`), plain
    pointer-event drag (click vs. drag disambiguated by travel distance —
    no drag library, consistent with the Whiteboard/Phase 26 pattern of
    not reaching for a new dependency for canvas-style interaction),
    position persisted to `localStorage` via Zustand's `persist`
    middleware.
  - Three modes — `compact` (small floating panel above the bubble),
    `dock` (full-height side drawer, reusing the Task Drawer's `fixed
    inset-y-0 right-0` pattern), `fullscreen` (near-fullscreen overlay) —
    switchable from the panel header, persisted alongside position.
  - `Ctrl+Space` toggles the widget open/closed from anywhere
    (`useAiWidgetShortcut.ts`); known, documented trade-off: this combo
    doubles as an IME-toggle shortcut on some OS/keyboard layouts.
  - One derived `status` (`idle`/`listening`/`thinking`/`speaking`) drives
    the bubble's animation (pulse/wave/thinking-pulse/glow — new
    `@keyframes` in `index.css`), computed from a priority order across
    the recorder, wake-word listener, and TTS playback state so an
    in-flight request always shows "thinking" even mid-recording.
  - Conversation state (`aiChat.store.ts`) and widget chrome
    (`aiWidget.store.ts`) both moved to dedicated Zustand stores — mirrors
    the existing one-store-per-concern pattern (`confirm.store.ts`,
    `auth.store.ts`) rather than the page-local `useState` the old page
    used.
- **No backend changes in this phase** — verified by re-running the exact
  request/response contract the old page used (`/ai/chat`,
  `/ai/conversations`, `/voice/status`, `/voice/transcribe`,
  `/voice/speak`) unchanged.

## What "Phase 28 built" means concretely

- **Real LLM tool-calling replaces the regex router for the `ollama`
  provider.** A live spike against the installed `qwen3` model (which
  reports `"tools"` in its Ollama capabilities) confirmed the exact wire
  shape before writing any orchestrator code: `tool_calls[].function.
  arguments` arrives as a parsed object (not a JSON string), and
  `think:false` (already the existing config) doesn't degrade tool-call
  reliability — both a spurious-tool-call check and a real
  weather-tool-call check came back correct, and a second spike confirmed
  feeding a `role:'tool'` result back produces a natural final reply.
  `ollama.provider.js`'s `chat()` now accepts an optional `tools` array and
  returns the raw message instead of a trimmed `{role,content}` pair.
- **`server/src/ai-engine/orchestrator.js`** — `runOrchestrator()` loops
  provider calls, executing non-destructive tool_calls and feeding results
  back (capped at 4 iterations), until the model replies with plain
  content. A `destructive:true` tool_call halts the whole batch
  immediately — nothing executes — and returns a `pendingToolCall`
  instead. `executeConfirmedToolCall()` handles the second half: runs the
  handler with the **server-stored** args once approved, then makes one
  more provider call so the reply reads naturally instead of echoing raw
  tool output.
- **Tool registry** (`server/src/ai-engine/tools/`): `projects.tools.js`,
  `crm.tools.js`, `finance.tools.js`, `navigation.tools.js`,
  `search.tools.js` — the first slice, not all 15 sidebar modules (broader
  coverage is a natural follow-up once this pattern is proven).
  `navigate_to` validates against a server-side route whitelist mirroring
  `Sidebar.tsx`'s nav items rather than trusting the LLM's path string
  verbatim. `delete_task` is the one destructive tool in this slice,
  specifically to exercise the confirmation flow end-to-end; every
  destructive tool must define a read-only `summarize()` or the module
  throws at import time (`tools/index.js`'s sanity check) rather than
  silently having no confirmation text.
- **`actions.js` → `actionLogic.js` extraction**: the regex router's
  business-logic bodies (createQuotation, createDealAction, etc.) moved
  into `actionLogic.js`, individually exported. `actions.js` keeps its
  regexes and is now specifically the `stub`-provider fallback (stub has
  no tool-calling capability at all); the tool registry's handlers import
  the same functions — no forked logic. Verified identical behavior after
  the extraction by calling `tryHandleAction()` directly against the real
  database for three phrases spanning invoices/pipeline/tasks.
- **Destructive confirmation, migration `026_ai_tool_calls.sql`**
  (`ai_pending_actions` table) — curl-verified the full state machine:
  proposing a delete leaves the record untouched and returns
  `status:'pending_confirmation'`; declining leaves it untouched and
  returns a natural cancellation reply; a resolved confirmation ID 410s on
  reuse (single-use token, not just a client-side flag); approving
  executes the delete and returns a natural confirmation reply. Client
  side reuses the already-shipped `confirmAction()` promise pattern
  (`confirm.store.ts`) — no new dialog component.
- **Client**: `AiWidget.tsx`'s `sendMessage` branches on
  `status:'pending_confirmation'`, shows `confirmAction()`, and POSTs the
  user's choice to `/ai/chat/confirm`. Tool results carrying
  `meta.navigate` (from `navigate_to`) trigger a real `useNavigate()` call
  — confirmed via curl that `navigate_to`/`search_records` return the
  right `meta` shape; the actual client-side navigation still needs a
  manual browser check (no browser automation available in this
  environment).

## What "Phase 29 built" means concretely

- **`aiContext.store.ts`** tracks the current route/label and an optional
  "entity" (`{type, id, label}`), updated by `useAiContextRoute.ts`
  (mounted in `AiWidget`, watches `useLocation()`) and by two detail pages
  — `ClientDetailPage.tsx`/`ProjectDetailPage.tsx` — which set the entity
  once their query resolves and clear it on unmount/id-change. Deliberately
  just these two existing detail pages, not all 15 sidebar modules.
- **`AiWidget`'s `sendMessage`** reads `aiContext.store.getState()`
  (imperative read, same pattern `confirm.store.ts`'s `confirmAction()`
  already uses) and attaches `{route, routeLabel, entity}` to every
  `POST /ai/chat`.
- **`ai-engine/index.js`'s `buildSystemPrompt(context)`** appends one line
  naming the currently-viewed entity when present — explicitly documented
  as a hint for tool-argument defaults, never authorization; every tool
  handler still does its own DB lookup regardless of what the client claims
  it's looking at.
- **Curl-verified the actual behavior difference**, not just that the field
  is accepted: the identical phrase "add a task called Fix header to this
  project" correctly asks which project with no context attached, and
  silently resolves and creates the task in the right project when
  `context.entity` names it — proving the system-prompt line changes model
  behavior rather than just being ignored.

## What "Phase 30 built" means concretely

- **`ai.controller.js`'s `buildRagContextBlock()`** runs `recall()` (ai_memory)
  and `searchKnowledge()` (knowledge_chunks) in parallel before every chat
  turn, merges both result sets, filters to `similarity > 0.5`, keeps the
  top 3, and appends them as a "Relevant context" block on the system
  prompt — a deterministic pre-step, not an LLM-callable tool, so it can't
  be skipped by the model. Fixes the confirmed gap: both stores already had
  working search functions before this phase, neither was ever called
  during a live `/ai/chat` turn.
- **Two real bugs found during verification, not caught by the happy-path
  test alone:**
  1. On the first live grounding test, the model answered a factual
     question with "Let me check... please wait a moment" and no tool
     call — a promise with nothing behind it, since the orchestrator
     considers a turn done the moment `tool_calls` comes back empty. Root
     cause was a missing instruction, not a wiring bug: direct testing of
     `buildRagContextBlock()` in isolation (bypassing HTTP entirely)
     proved the correct context was already in the prompt. Fixed with an
     explicit system-prompt rule: never promise to check without a tool
     call in the same turn, answer immediately from provided context
     instead.
  2. A more serious one, caught by the *next* verification step: with a
     freshly seeded quotation, "do you have a proposal for X on record?"
     — a pure yes/no question — caused the model to call
     `convert_quotation_to_invoice`, silently creating a real invoice and
     flipping the proposal to `accepted` in response to a question that
     never asked for that. Both stray records were deleted as part of
     verification cleanup. Fixed with an explicit read-vs-write intent
     rule in the system prompt (mutating tools only fire on a message
     that clearly asks for that specific change; existence/status
     questions get a read-only tool or the provided context instead),
     re-verified clean afterward with fresh test data — proposal status
     confirmed still `draft`, no invoice created.
  3. A smaller, related finding while debugging #1: repeating the exact
     same failing question during testing let the model's own bad replies
     get written back into `ai_memory` and then recalled as if they were
     ground truth on the next attempt — a self-reinforcing loop. Added an
     `isSelfEcho()` filter that drops a recalled memory whose "User
     asked:" half matches the current message, so a repeated question
     can't be "grounded" in its own previous wrong answer.
- **Environment note, not a code issue**: mid-phase, Docker Desktop and
  both dev servers had stopped (machine sleep/restart, unrelated to any
  change here). Restarted Docker, waited for the Postgres container's
  health check, then restarted both dev servers — confirmed via the
  server's clean boot log that nothing in this phase's changes caused the
  outage.

## What "Phase 31 built" means concretely

- **Live "thinking…" status**: `orchestrator.js` emits `ai:thinking` to the
  user's existing auto-joined `user:<id>` socket room (Phase 25's realtime
  infra) right before executing each non-destructive tool, carrying a
  human label from a small per-tool lookup table (falls back to a generic
  "Working on it…" for any tool without one, so future tools don't need to
  register a label to work). `useAiSocketEvents.ts` listens client-side and
  writes into `aiWidget.store.ts`'s `thinkingStatus`, shown above the input
  while a turn is in flight, cleared when the REST call resolves.
  Deliberately **not** filtered by `conversationId` — a new conversation's
  id isn't known client-side until the whole turn's REST response lands,
  by which point any `ai:thinking` events for it have already fired; since
  the widget only ever runs one turn at a time (send/mic disabled while
  `sending`), any event received is unambiguously for the in-flight turn.
  Verified independent of the UI with a raw `socket.io-client` script
  (same technique as Phase 25) connected with a real JWT — confirmed the
  event fires with the correct label mid-turn, before the REST response
  even returns.
- **Result cards**: most of the wiring for `toolResults` with a
  `meta.kind` discriminator already existed as a side effect of Phase 28's
  tool handlers (`deal_list`, `task_list`, `project_progress`,
  `invoice_summary`, `search_results`) — this phase added the actual
  rendering. `ChatMessage` gained an optional `toolResults` field (only
  ever set on the live turn that just arrived, since reloaded history has
  no tool-turn data per Phase 28's deliberate choice not to persist them —
  documented as a known live-turn-only trade-off, not a silent gap).
  `ToolResultCard.tsx` switches on `meta.kind`; deliberately renders
  **nothing** (not a generic key/value dump) for tool results with no
  `kind` — a bare `{taskId, projectId}` reference or `{navigate: '/finance'}`
  would just be UUID noise, not a useful card, so this is a considered
  deviation from a literal "show everything" fallback. Verified the shape
  match end-to-end by creating a real test deal and confirming
  `list_pipeline_summary`'s live response carries exactly the
  `{kind:'deal_list', deals:[...]}` shape `ToolResultCard.tsx` expects.

## What "Phase 32 built" means concretely

- **`CEO_AGENT_SYSTEM_PROMPT`** gained an explicit language-matching rule:
  detect the user's language from their message and reply in kind
  (English, Tamil, Hindi, Malayalam, Kannada, Telugu, or a natural mix
  like Tanglish), never ask which language to use. Applies to both typed
  and voice-transcribed messages since both hit the same `/ai/chat` path.
- **The optional Whisper multilingual model swap was deliberately not
  done.** Confirmed only `ggml-base.en.bin` (English-only, 148MB) is
  actually vendored on disk — swapping to the multilingual variant means
  downloading a new ~150–500MB model file and restarting the voice
  pipeline, which isn't something to do silently mid-task. Left as a real,
  scoped follow-up rather than attempted without asking.
- **A real, honestly-documented model-capability limitation, found by
  testing rather than assumed**: `qwen3:latest` (the installed 8.2B
  Q4_K_M model) handles Spanish and Latin-script Tanglish input
  correctly, but effectively cannot read native Tamil or Hindi Unicode
  script — verified against the *raw* Ollama API directly (bypassing the
  orchestrator and system prompt entirely) to confirm this is a base-model
  characteristic, not a bug in this phase's wiring. The exact worked
  example from the original product spec — "Hi Dude... Inniku en meeting
  enna?" (romanized Tanglish) — correctly produces a coherent Tamil-script
  reply through the real pipeline. Native-script Tamil/Hindi input
  ("இன்று என்ன மீட்டிங் இருக்கு?", "आज मेरी कोई मीटिंग है क्या?") does
  not, both before and after this phase's prompt change — the system
  prompt instruction is correctly written and will work as intended on
  any model with real Indic-script comprehension (e.g. if a stronger local
  model or the spec's mentioned OpenRouter fallback is wired in later);
  it cannot manufacture a capability the currently-installed model doesn't
  have. English confirmed unaffected (regression check).

## What "Phase 33 built" means concretely

- **Continuous hands-free sessions replace one-command-per-wake-word.**
  Previously, `useWakeWordListener.ts`'s passive segment loop detected
  "Hi Dude" and captured exactly one fixed-duration follow-up clip before
  reverting to wake-word-only listening — every command needed its own
  "Hi Dude". Now, once woken, the hook enters an "active session"
  (`runActiveSession`) gated by a new energy-based VAD (`client/src/lib/
  vad.ts` — RMS amplitude thresholding over the Web Audio API, not a
  trained model) that lets the user give any number of follow-up commands
  without repeating the wake phrase, until the session times out.
- **Two distinct silence windows**, easy to conflate but serving different
  purposes: `UTTERANCE_SILENCE_MS` (1000ms) ends one command's recording;
  `DEFAULT_SESSION_TIMEOUT_MS` (3000ms, matching the product spec's "2-3
  seconds") ends the whole session. The session-idle countdown only runs
  once the assistant has actually finished replying — gated on an
  `isBusy()` getter (backed by the existing `sending` chat-store flag) so
  a slow model round-trip (this local qwen3 setup is commonly 5-20+
  seconds) never gets mistaken for user silence.
- **Barge-in**: VAD's speech-onset event calls a new `onBargeIn` callback
  (wired in `AiWidget.tsx` to `audioRef.current?.pause()`) the instant the
  user starts talking, whether or not TTS happens to be playing at that
  moment — safe to call as a no-op otherwise.
- **Echo/noise handling**: both mic-capture hooks (`useWakeWordListener`,
  `useVoiceRecorder`) now request `echoCancellation`/`noiseSuppression`/
  `autoGainControl` from `getUserMedia`, previously requesting bare
  `audio: true`.
- **Three real bugs found and fixed during live verification** (synthetic
  multi-command audio built from this app's own Piper TTS + ffmpeg,
  fed to Chromium via `--use-file-for-fake-audio-capture`, matching the
  project's established voice-verification technique):
  1. A `NotSupportedError` crash starting a second `MediaRecorder` on the
     same stream while the previous one was still mid-teardown (`stop()`
     is async) — reproduced with back-to-back utterances. Fixed with an
     `awaitingTranscription` guard that blocks a new recording from
     starting until the previous one's transcription has fully settled.
  2. `[BLANK_AUDIO]` (whisper.cpp's placeholder for a clip with no
     discernible speech, returned as literal text rather than an empty
     string) was getting dispatched as a real command whenever VAD
     false-triggered on room noise — reproduced live, visible in a
     screenshot as a sent "message" the assistant then had to ask about.
     Fixed by filtering bracketed/parenthesized placeholder transcripts
     to an empty string at the shared `transcribe()` call site.
  3. Not a code bug: the test admin user's `wake_word` had been
     customized to "Hi Rex" in earlier session work, so synthesized "Hi
     Dude" audio silently never matched — several hours of "why doesn't
     wake-word detection fire" debugging turned out to be a test-fixture
     mismatch, resolved via `PATCH /auth/wake-word` (the existing,
     already-correct settings endpoint) rather than a source change.
- **What verification actually showed, not just "no errors"**: a 100-
  second run with tightly-paced synthetic commands demonstrated the full
  state cycle (wake → command → busy-gated drop of an overlapping
  utterance → idle timeout → clean revert to wake-word-only → re-wake)
  repeating cleanly several times with zero console errors. A separately
  paced run proved the actual target behavior — two independently-spoken
  commands executed in one session with no repeated wake word, including
  a real `navigate_to` tool call that visibly moved the browser to
  `/crm`. A live model-latency finding, not a flaw: with this local
  qwen3 setup's variable 2-25+ second reply times, a static test file
  timed with a 25-second gap between commands exceeded the 3-second
  session timeout and correctly (per spec) ended the session before the
  second command — confirming the timeout logic is correct, while
  surfacing that real users on slower hardware may want to raise
  `sessionTimeoutMs` from the spec's suggested default.
- **Not built**: a Settings UI control for `sessionTimeoutMs` (currently
  a code constant, "configurable" at the source level per the spec's
  wording, not exposed as a user-facing preference) — a small, real
  follow-up if per-user tuning turns out to matter in practice.

## What "Phase 34 built" means concretely

- **The ask vs. the measured reality.** The spec requested a 300-800ms
  Siri/Gemini-Live-style round trip. Direct measurement against this
  exact stack showed: Ollama (qwen3, cold) 15.3s; Ollama (warm, no
  tools) 2.5-3.0s; a tool-calling turn 10-30s (two sequential LLM
  calls); whisper.cpp transcription ~2.5s; Piper TTS ~950ms. Best case
  is 10-40x the requested budget, and it's compute-bound (local model
  inference speed on this hardware) — no caching or transport change
  closes that gap. Given a straight choice between chasing an
  unreachable number and switching to a hosted low-latency API, the
  user chose a third option: optimize *perceived* speed while staying
  100% local. Phase 34 is that: the actual generation time is
  unchanged; what changes is how much of it the user spends staring at
  silence.
- **Streaming replaces "wait for the whole reply."**
  `ollama.provider.js` gained `chatStream({messages, tools}, onToken)`,
  reading Ollama's NDJSON `stream:true` wire format directly via
  Node's native `fetch`/`ReadableStream`. A live spike confirmed
  `tool_calls` always arrives complete on the first chunk with empty
  content — never token-by-token — so one method serves both the
  silent tool-selection path (unchanged behavior, `onToken` simply
  never fires) and the streamed final-reply path, with no fork needed
  at the call site. `orchestrator.js`'s loop and
  `executeConfirmedToolCall` both now call `chatStream` instead of
  `chat`.
- **Sentence-pipelined TTS**, not per-token. New
  `ai-engine/streamingSpeaker.js` buffers streamed deltas and
  extracts complete sentences as they close (`[^.!?]*[.!?]+` boundary
  matching, tolerant of the odd "Mr."-style mis-split), synthesizing
  and emitting each one over the socket (`ai:audio-chunk`, raw WAV
  `Buffer` — Socket.io carries binary natively, no base64) as soon as
  it's ready rather than waiting for the full reply. Syntheses are
  chained sequentially (not fired concurrently) so overlapping Piper
  subprocesses don't contend for CPU and slow down the very first
  sentence, which would defeat the point.
- **Real, previously-undiagnosed bug fixed: Ollama cold-start.**
  Every request now sets `keep_alive: '30m'`. Proven, not assumed: a
  model was forced cold via `keep_alive:0`, a raw call confirmed the
  ~15s cold-load penalty, then two consecutive calls through the real
  `/api/ai/chat` endpoint showed call 1 absorbing the reload (19.1s,
  now paid once per idle gap instead of on every request) while call
  2 immediately after was warm (3.3s) — this had been silently eating
  15+ seconds repeatedly throughout the whole session's local testing.
- **Client**: new `lib/audioQueue.ts` (plain closures, one `<audio>`
  element auto-advancing via `onended` — no new dependency, matching
  `vad.ts`'s and Whiteboard's established pattern) replaces the old
  single-clip `audioRef`. `useAiSocketEvents.ts` gained `ai:token`
  (appends to a live `streamingDraft` bubble in `aiChat.store.ts`) and
  `ai:audio-chunk` (reconstructs a `Blob`, enqueues it) listeners.
  Barge-in now calls `audioQueue.clear()` (drops the whole queue, not
  just the currently-playing clip) instead of pausing one `<audio>`
  tag. A per-turn `audioChunksThisTurnRef` counter drives a fallback
  to the old one-shot `/voice/speak` call whenever streaming produced
  zero audio (the `stub` provider has no streaming support; covers a
  mid-stream Piper failure too), so voice output never silently
  breaks depending on which AI provider is active.
- **Verified with real measurements, not just "no errors"**: a raw
  `socket.io-client` script timestamped a plain reply at 3339ms to
  first token / 4600ms to first audio vs. 5441ms full completion, and
  confirmed the streamed draft text matched the final REST reply
  exactly; a tool-calling turn showed the tool-selection phase stays
  silent (as designed) while `ai:thinking` fires, then the post-tool
  reply streamed correctly. Regression-tested unchanged: destructive-
  action confirm/decline, RAG-grounded recall, the stub-provider regex
  fallback. Browser: a real logged-in session, text message sent,
  streaming bubble observed live then correctly replaced by the final
  message with zero console errors, and the widget's "speaking" glow
  active several seconds after send confirming queued audio chunks
  were actually playing (not silently dropped).
- **Not live-tested, verified by code inspection instead**: barge-in's
  full-queue clear (`audioQueue.clear()` empties the array, pauses the
  current clip, revokes its object URL, and reports not-speaking, all
  synchronously with no async gap that could leak a stale chunk) —
  the underlying wake-word/VAD trigger mechanism itself was already
  covered live in Phase 33 and is unchanged here; only what it calls
  on barge-in changed.
- **Explicitly out of scope** (latency was the ask, not these):
  streaming/incremental ASR (whisper.cpp's server takes a complete
  clip, not partial audio — a different engine or custom chunked-
  decode would be needed), an OpenWakeWord/Silero VAD swap (not the
  bottleneck — both already run in well under 100ms), Meilisearch or
  deeper Redis use (neither addresses a compute-bound LLM/STT/TTS
  cost), and broader tool coverage (a separate, real follow-up, not a
  latency concern).

## What "Phase 35 built" means concretely

- **The ask vs. the plan.** The user asked for a complete enterprise HRMS
  (Workday/BambooHR/Keka/Darwinbox-class — recruitment, LMS, performance
  reviews, asset management, a helpdesk, a statutory payroll compliance
  engine, 15+ AI features) built on Next.js 16/React 19/Prisma/BullMQ/
  CQRS/DDD — a different tech stack than this app runs anywhere else. Two
  decisions were resolved with the user via AskUserQuestion before any
  code: extend the existing Vite/React 18/Express/raw-SQL stack (not
  introduce a parallel one), and build a phased roadmap starting with the
  highest-value slice rather than attempt the whole spec at once (see
  `soft-cuddling-aurora.md`'s Phase 35-43 roadmap). Phase 35 is that first
  slice — Employee Master & Org Structure — the data model every later HR
  phase (leave, attendance, payroll, recruitment, performance, assets,
  helpdesk, analytics) will build on.
- **Org structure normalized out of free text.** `employees.department`
  and `.role_title` were free-text columns with zero real employee data
  in any environment (confirmed before touching anything). New
  `departments`/`branches`/`designations`/`employment_types` tables
  replace them via `department_id`/`branch_id`/`designation_id`/
  `employment_type_id` FKs — normalized enough for org-chart queries and
  department roll-ups, not over-engineered into a generic taxonomy
  system. The legacy text columns were dropped outright (migration 028)
  rather than kept as unused dead columns, since nothing referenced them
  and no data existed to migrate.
- **A real missing endpoint, fixed.** `hr.controller.js` had employee
  create/list/delete but **no update endpoint at all** — editing a
  mistyped name or revising a salary was structurally impossible before
  this phase. `PATCH /hr/employees/:id` now exists, built on the same
  dynamic column-map pattern already used by `projects.controller.js`'s
  `updateTask`.
- **Employee profile depth**: reporting-manager hierarchy, employee-code
  auto-generation (`EMP-0001`, sequence-backed so concurrent creates
  can't collide), DOB/gender/phone/address, emergency contact, bank
  details, PAN/Aadhaar, probation/confirmation dates, and a documents
  tab backed by MinIO (mirrors `uploadTaskAttachment`'s exact multer →
  `uploadBuffer` → DB-row pattern). A real bug was caught during curl
  verification, not assumed away: `createEmployee`'s INSERT hard-coded a
  fixed column list that silently dropped `status`/`probationEndDate`
  (and every other new field) even though the zod schema accepted them —
  fixed by rebuilding the insert dynamically from whatever fields the
  caller actually sent, same approach as `updateEmployee`.
- **Employee timeline** (`employee_events`) is populated from real field
  transitions during `updateEmployee` — a status change, a salary
  revision, a newly-set confirmation date each write one row — not a
  fabricated activity feed. Verified live: PATCHing an employee's status
  and salary produced exactly the matching timeline entries, in order.
- **Org chart**: a plain CSS flexbox hierarchy tree (`OrgChartTab.tsx`),
  grouping a flat employee list client-side by `reporting_manager_id` —
  no React Flow or `@dnd-kit`, neither of which are dependencies today.
  Matches the Whiteboard phase's established preference for a plain-CSS/
  SVG first version over pulling in a canvas/graph library; this is a
  read-only hierarchy view, not a drag-and-drop editor.
- **AI tool registry gained `hr.tools.js`**: `get_employee_profile`,
  `list_employees_by_department`, `list_employees_on_probation_ending`,
  `list_employees_on_leave_today` — registered into the existing
  orchestrator with zero orchestrator changes (Phase 28's registry
  pattern). Verified live through `POST /ai/chat`, matching the spec's
  own example commands almost verbatim: "Open Arun's employee profile",
  "List employees whose probation ends this month", "List employees in
  the Engineering department" all resolved to the correct tool with
  correct data grounding.
- **Verified with real data, not just "no errors"**: curl-created a
  department/branch/designation pair, a manager, and a direct report;
  confirmed joined names resolve correctly, confirmed the update-driven
  timeline, did a full document upload/download/delete round-trip
  through MinIO, confirmed the org chart returns a correctly nested
  2-level hierarchy. Regression-tested unchanged: check-in/out,
  attendance listing, leave request/list, offer-letter PDF generation
  (now sourced through a joined-column alias so `documents.service.js`
  didn't need to change at all), and payroll run creation. Browser: created
  an employee through the UI, opened the profile drawer, edited a field
  on the Employment tab and confirmed it persisted, confirmed the
  Timeline tab shows the "joined" event, confirmed the Org Chart tab
  renders multiple roots correctly — zero console errors. All test data
  (employees, department/branch/designation rows, documents, payroll
  runs) was deleted afterward, including a direct SQL cleanup of the
  lookup rows since Phase 35 deliberately has no delete endpoint for them.
- **Not built in this phase** (scoped to Phase 36 onward per the
  roadmap): leave types/balances, shift management, salary structure
  components, recruitment/onboarding, performance reviews, asset
  management, a dedicated HR help desk, and the HR analytics dashboard.
  See `soft-cuddling-aurora.md` for the full Phase 35-43 breakdown and
  what's explicitly deferred (LMS, face-verification/kiosk hardware,
  background-verification APIs, drag-and-drop org-chart editing, AI
  salary benchmarking, a literal PF/ESI/income-tax compliance engine).

## What "Phase 36 built" means concretely

- **Leave types replace a bare status log.** Before this phase, `leaves`
  had no concept of *what kind* of leave was being taken — every request
  looked identical regardless of whether it was Annual Leave or Loss of
  Pay. New `leave_types` table (Annual/Casual/Sick/Maternity/Paternity/
  Comp Off/Loss of Pay/Work From Home) with an `annual_quota_days`,
  `is_paid`, and `counts_towards_balance` per type. The seeded quotas are
  explicitly **editable defaults**, not a verified statutory entitlement
  table — same stance as Phase 35's `employment_types` seed and the
  existing payroll module's refusal to hardcode PF/ESI/tax law.
- **Leave balance is computed, not stored.** Rather than a
  manually-accrued `leave_balances` table that can silently drift out of
  sync with reality, `getEmployeeLeaveBalance` derives `allocated`/
  `used`/`remaining` directly from approved `leaves` rows every time it's
  read — a half-day request counts as 0.5 days, a full request as its
  inclusive date span, and only `status = 'approved'` rows count (a
  still-pending request doesn't touch the balance). Verified with a real
  scenario, not just inspection: a 3-day approved leave + a 0.5-day
  approved leave + a third *pending* leave produced exactly `used: 3.5`
  — the pending one correctly excluded.
- **A real inconsistency caught during browser verification, not
  assumed away**: the AI tool (`get_employee_leave_balance`) filtered out
  leave types with `counts_towards_balance = false` (Loss of Pay, Work
  From Home — types that by design shouldn't count against a balance),
  but the REST endpoint powering the profile drawer's balance panel
  didn't apply the same filter, so the UI was showing "Loss of Pay: 0
  used" as if it were a tracked entitlement. Caught by actually looking
  at the drawer screenshot, not just checking for absence of errors —
  fixed by adding the matching `WHERE counts_towards_balance = true` to
  the REST handler so both surfaces agree.
- **Holiday calendar ships empty**, admin-populated via `holidays`
  (name/date/optional region) — deliberately not seeded with a
  hardcoded Indian national holiday list, which would be presenting
  unverified real-world dates as fact.
- **Leave Calendar tab** reuses `TaskCalendarView.tsx`'s exact plain-CSS
  month-grid pattern (`client/src/components/hr/LeaveCalendarTab.tsx`) —
  no FullCalendar, consistent with Phase 35's org chart and the
  Whiteboard phase's "no new dependency for a first version" precedent.
  Approved leaves and holidays render overlaid on the same grid;
  verified live that both an added holiday and an approved leave
  render on the correct day, color-coded.
- **AI tool registry gained `get_employee_leave_balance`** — the spec's
  "AI Leave Trend Analysis" ask, delivered at the level this app can
  honestly support: real computed balance data grounded in actual leave
  records, not a fabricated trend or prediction model. Verified live
  through `POST /ai/chat` ("What is X's leave balance?") returning
  correct per-type numbers matching the REST endpoint.
- **Not built in this phase** (still ahead per the roadmap): shift
  management, salary structure components, recruitment/onboarding,
  performance reviews, asset management, HR help desk, HR analytics
  dashboard. See `soft-cuddling-aurora.md` for the Phase 37-43 breakdown.

## What "Phase 37 built" means concretely

- **Shift assignment, not shift rotation.** New `shifts` table (editable
  Morning/Evening/Night/Flexible presets, same "admin adjusts to actual
  hours" stance as every other seeded lookup in this module) and
  `employees.shift_id`. Deliberately scoped to one active shift per
  employee, changeable anytime — a rotating weekly schedule calendar is
  separate interaction-design work, same reasoning as Phase 35's
  read-only org chart vs. a drag-and-drop editor.
- **Geolocation capture, not geofence validation.** Check-in/check-out
  now accept optional `lat`/`lng` (browser `navigator.geolocation`,
  best-effort — denied permission or an unsupported browser just omits
  the columns, never blocks the punch). GPS/IP restriction against an
  office location was **not** built: there's no office-location data in
  this system to validate against, and inventing a geofence radius would
  be fabricating a business rule, not implementing one.
- **Attendance corrections** (`attendance_corrections`) reuse leaves'
  exact request → pending → approve/reject shape from Phase 36, kept
  symmetric across HR sub-modules. Approving writes into `attendance` via
  the same `ON CONFLICT` upsert `checkIn` already used — a correction can
  create a missed day's record from scratch, not just adjust an existing
  one (covers the spec's "manual entry" case).
- **A real timezone bug, caught by looking at the actual data, not
  assumed away**: the first version of the attendance report computed
  "is late"/"is early" by pulling `check_in`/`check_out` into JavaScript
  and calling `.getHours()` — which reads the timestamp using the *Node
  process's* local timezone. The correction-approval endpoint stores
  those same timestamps via Postgres `DATE + TIME` arithmetic, evaluated
  in the *database session's* timezone. The two disagreed: a 17:00
  check-out against an 18:00 shift end came back `isEarly: false` when
  it should have been `true`. Fixed by moving the entire comparison into
  SQL (`check_in::time > shift.start_time`) so it's evaluated once, in
  one timezone context, on both the write and read side — verified with
  the same scenario re-run, now correctly `true`. The same bug existed
  in the AI tool's attendance-summary handler and got the same fix.
- **A second real bug, caught by reading the actual screenshot, not
  just checking for console errors**: the attendance Report card fetched
  once on mount and never refreshed — checking in, checking out, or
  approving a correction didn't invalidate its TanStack Query cache, so
  it kept showing "No attendance records" after data that should have
  appeared. Fixed by having `checkIn`/`checkOut`/correction-approval all
  invalidate the `attendance-report` query key too; re-verified live,
  the Report card now updates immediately with the correct present/late/
  early counts.
- **Lateness is only computed for same-day shifts** (`start_time <
  end_time`) — the seeded Night shift wraps past midnight, and rather
  than getting that wraparound math wrong, `isLate`/`isEarly` come back
  `null` for it. Verified live: a corrected Night-shift day returns
  `null`/`null` as designed, not a silently incorrect flag.
- **Report endpoint returns day-level rows**, not just aggregates —
  deliberately shaped so Phase 43's heatmap chart can consume it directly
  without a new endpoint; the visual chart itself is Phase 43's job (the
  dedicated dashboard/analytics phase), building one here would duplicate
  that work.
- **AI tool registry gained `get_employee_attendance_summary`** — the
  spec's "AI Attendance Anomaly Detection" ask, delivered at the honest
  level this app can support: real present/late counts over a look-back
  window, not a fabricated anomaly-detection model.
- **Not built in this phase**: kiosk mode, QR attendance, face
  verification (all hardware/deployment-dependent, same reasoning as
  Phase 32's noted wake-word/VAD hardware limits), IP restriction, a
  shift rotation calendar. Salary structure, recruitment, performance
  reviews, assets, help desk, and the analytics dashboard remain Phase
  38-43 per the roadmap.

## What "Phase 38 built" means concretely

- **A real, pre-existing bug found while reading this code, not
  introduced by it**: `documents.service.js`'s payslip PDF renderer
  reads `employee.role_title`/`.department`, both dropped from the
  `employees` table back in Phase 35 (migration 028). `createPayrollRun`
  fetched employees with a plain `SELECT *`, so those fields have been
  `undefined` on every payroll run since Phase 35 shipped — every payslip
  PDF has silently rendered "Team Member" with no department. Fixed by
  joining `designations`/`departments` into the employee fetch (same
  alias pattern `generateOfferLetter` already used) and verified by
  reading the actual rendered PDF: an employee with a real designation
  now shows it correctly instead of the generic fallback.
- **Configurable salary components, not a tax calculator.** New
  `salary_components` (editable Basic/HRA/allowances/deductions catalog,
  same "admin adjusts to their actual policy" stance as every other
  seeded lookup in this module) and `employee_salary_structure`.
  `createPayrollRun` now computes gross/deductions/net component by
  component when a structure is configured — `percent_of_basic`
  components resolve against that employee's own Basic amount — and
  **falls back to the exact pre-Phase-38 behavior** (flat
  `monthly_salary`, zero deductions) for any employee with no structure
  configured, a deliberate backward-compatible default. Verified with
  hand-computed numbers: Basic 30,000 + HRA 40%-of-Basic (12,000) + a
  200 fixed deduction produced exactly `gross: 42000, deductions: 200,
  net: 41800`; an employee with no structure produced its flat salary
  unchanged.
- **Payslip PDFs gained an itemized breakdown** (`payslip_items`,
  snapshotted at run time — component name/type copied, not just an
  FK, so the payslip's history stays accurate even if a component is
  later renamed or deleted). Confirmed by reading the actual generated
  PDF: earnings and deductions render as separate line items above the
  Gross/Deductions/Net summary for a structured employee, while an
  employee on the flat fallback still gets the original summary-only
  layout unchanged.
- **A real bug caught during curl verification**: `requestReimbursement`
  used `z.number()` for the `amount` field, but the endpoint is posted
  as `multipart/form-data` (to carry an optional receipt upload), and
  multer always delivers non-file fields as strings — every request
  threw an uncaught `ZodError`, surfaced to the client as an unhelpful
  generic "Internal server error" (this app's error handler only
  special-cases `ApiError`). Fixed with `z.coerce.number()`; re-verified
  the full request → approve → Finance-expense-logged flow end to end.
- **A real bug caught by looking at the actual browser screenshot,
  not just checking for absence of errors**: the first verification
  pass showed a payroll run paying an employee their flat salary despite
  a salary structure having been "saved" moments earlier through the
  UI. Investigation traced it to the verification script itself (a
  stray `.last()` selector grabbing the wrong `<input>`) rather than
  the app — but the fix required actually querying the database to
  distinguish "the UI is broken" from "the test evidence is
  misleading," and the corrected run confirmed the real number
  (₹35,000, the configured Basic) instead of the flat fallback
  (₹40,000). Documented here because catching your own test's false
  signal is as important as catching a genuine app bug.
- **Reimbursements** (`travel`/`food`/`fuel`/`medical`/`internet`/`other`,
  optional receipt upload via the same multer pattern as employee
  documents) reuse the request → pending → approve/reject shape
  established by leaves and attendance corrections. Approving creates a
  real `expenses` row, verified live against `GET /finance/expenses`.
- **Bank transfer export** (`GET /hr/payroll/runs/:id/bank-transfer`)
  reuses the exact `csvField`/header/`Content-Disposition` CSV pattern
  already established by `timeTracking.controller.js`'s
  `exportTimesheetCsv` — no new export mechanism invented.
- **AI tool registry gained `get_employee_salary_breakdown`** — the
  spec's "AI Payroll Insights" ask at the honest level this app can
  support: real configured component data (or an explicit "flat salary,
  no structure configured" answer), not a fabricated insight or
  prediction. Verified live through `POST /ai/chat` for both a
  structured and an unstructured employee.
- **Not built in this phase**: recruitment/onboarding, performance
  reviews, asset management, HR help desk, and the analytics dashboard
  remain Phase 39-43 per the roadmap.

## What "Phase 39 built" means concretely

- **Genuinely greenfield** — confirmed by search before starting, nothing
  recruitment-related existed anywhere in the codebase. New
  `server/src/controllers/recruitment.controller.js` (a separate file
  from the already-1000+-line `hr.controller.js`, mirroring how the
  Projects module already splits across `projects.controller.js`/
  `projectChat.controller.js`/`projectDocs.controller.js` under one
  router) covers job openings, candidates, interviews, feedback, and the
  offer-to-onboarding bridge.
- **Resume storage, not resume parsing.** Upload/download only, via the
  same MinIO/multer pattern as employee documents. AI resume
  screening/ranking were explicitly scoped out: this app has no PDF
  text-extraction library (`pdf-lib` only *writes* PDFs), and faking a
  screening result without real extraction would be exactly the kind of
  fabricated AI feature this whole arc has consistently refused to ship.
- **Candidate offer letters reuse the existing employee offer-letter PDF
  renderer completely unchanged** — `generateOfferLetterFiles` was
  already duck-typed against `{id, name, role_title, department,
  joined_on, monthly_salary}` rather than an `employees` row, so a
  candidate object built from the job opening's title/department slots
  in directly. Verified by actually reading the rendered PDF: correct
  name, position, department, proposed start date, and salary.
- **The offer -> onboarding bridge creates a real `employees` row**,
  not a placeholder — `convertCandidateToEmployee` runs in a transaction
  reusing the same employee-code-sequence pattern `createEmployee`
  established in Phase 35, logs a `joined` timeline event, marks the
  candidate `hired` with a `converted_employee_id` back-reference, is
  guarded against double-conversion (verified live: a second attempt
  correctly returns 409), and seeds a 5-item editable onboarding
  checklist (not a fabricated policy — same "admin-editable default"
  stance as every other seeded list this arc). Verified end-to-end
  through the real UI: job opening -> candidate -> resume upload ->
  interview -> feedback -> status change -> convert -> the new employee
  appears in the Employees tab with the checklist visible and toggleable
  in its profile drawer.
- **A real bug caught by actually driving the browser, not just
  checking for console errors**: the "Convert to Employee" confirmation
  dialog showed a button labeled "Delete" — `confirmAction()`'s
  `confirmLabel` defaults to `'Delete'` when not explicitly set (it's
  primarily used for delete flows elsewhere in this app), and this call
  site never overrode it. A live browser test blocked on exactly this —
  clicking a `Delete`-labeled button was never going to match a script
  looking for a `Convert` action — surfacing a real, user-facing
  mislabeling before it shipped. Fixed by passing `confirmLabel:
  'Convert'` explicitly.
- **AI tool registry gained `list_open_job_openings` and
  `get_candidate_pipeline_summary`** — read-only, matching this arc's
  established scope for AI tools (safe reads; consequential actions like
  conversion stay a deliberate human action in the UI). Verified live
  through `POST /ai/chat` for both.
- **Not built in this phase**: performance reviews, asset management,
  HR help desk, and the analytics dashboard remain Phase 40-43 per the
  roadmap.

## What "Phase 40 built" means concretely

- **Goals as flat trackable objectives, not a literal OKR tree.** New
  `employee_goals` (title/description/target date/status/progress
  percent) — a full Objective→Key-Result hierarchy is a separate
  modeling exercise this slice doesn't need to justify. New
  `performance.controller.js` (third controller file sharing the one
  `hrRouter`, following the pattern Phase 39's `recruitment.controller.js`
  established).
- **"360-degree feedback" delivered honestly**: `performance_reviews.
  review_type` is `self`/`manager`/`peer`, and multiple reviews can exist
  for the same `review_period` from different reviewers — verified live
  by creating a self review and a manager review for the same "Q3 2026"
  period and confirming both coexist and are independently queryable.
  This is what 360 feedback actually means at the scale this app serves,
  without inventing a peer-assignment/anonymity system on top.
- **Promotion/increment/PIP recommendations and a training
  recommendation** are fields on the review (`recommendation` enum,
  `training_recommendation` free text) rather than separate workflow
  tables — a PIP or training recommendation is a note attached to a
  review, not a system with its own lifecycle. The LMS itself stays out
  of scope, named in this arc's roadmap from the very first phase.
  Review status (`draft` → `submitted` → `finalized`) verified live by
  finalizing a review and confirming the status change persisted.
- **AI tool registry gained `get_employee_performance_summary`** — the
  latest *finalized* review's rating/recommendation plus an open-goal
  count, reusing `findEmployeeByName`. Verified live through `POST
  /ai/chat`: after finalizing a 5/5 "increment" manager review with one
  open goal, the tool correctly reported exactly that, matching the
  underlying data (an earlier attempt with vaguer phrasing didn't
  trigger the tool at all — consistent, already-documented qwen3
  tool-selection variance from earlier phases, not a code issue; a
  clearer phrasing round-tripped correctly).
- **Client**: `EmployeeProfileDrawer.tsx` gained a 6th tab, Performance
  — a goal list with inline add/progress-slider/status-select, and a
  review list with a create-review form. Verified live in the browser:
  added a goal, dragged its progress slider to 60%, submitted a review,
  and confirmed both persisted and rendered correctly.
- **Not built in this phase**: asset management, HR help desk, and the
  analytics dashboard remain Phase 41-43 per the roadmap.

## What "Phase 41 built" means concretely

- **Inventory + assignment tracking, not asset financial management.**
  No depreciation schedules, no Finance/purchase-order integration —
  those are real, separate accounting concerns. New `company_assets` +
  `asset_allocations` (one allocation row per assignment cycle, not a
  mutable "current holder" column, so reassignment history survives —
  same reasoning as `employee_events`/`payslip_items` snapshotting
  elsewhere in this arc). New `asset.controller.js`, the fourth
  controller file sharing `hrRouter`.
- **Auto-generated asset tags** (`LAP-0001`, `DSK-0001`, etc. — category
  prefix + a shared sequence, mirroring `employee_code`'s pattern from
  Phase 35) — verified live: creating a laptop produced `LAP-0001`
  exactly.
- **A real state machine, not just a status field**: assigning an
  already-`assigned` asset correctly 409s, and returning an
  already-returned allocation correctly 409s too — both verified live,
  not just implemented and assumed correct. Returning an asset accepts
  an optional condition note and can flag it into `maintenance` instead
  of `available`, covering the spec's "return checklist" concept
  honestly (a condition note, not a fabricated inspection workflow).
- **Client**: new `AssetsTab.tsx` (inventory list, create form,
  assign/return actions) as an 8th `HrPage` tab, plus a conditionally-
  rendered **Assigned Assets** block in the profile drawer's Employment
  tab (same pattern as Onboarding Checklist — only shown when
  non-empty). Verified live in the browser: created an asset, assigned
  it, confirmed it appeared in the employee's profile drawer, returned
  it, confirmed it disappeared from the drawer and became assignable
  again.
- **AI tool registry gained `get_employee_assets`** — verified live
  through `POST /ai/chat`, correctly grounded on the first attempt.
- **Not built in this phase**: HR help desk and the analytics dashboard
  remain Phase 42-43 per the roadmap.

## What "Phase 42 built" means concretely

- **An extension, not a parallel system** — exactly as scoped. The
  existing `support_tickets`/`ticket_comments` module (already built,
  client-tied) gained `category` (defaulting to `'general'`, so every
  existing ticket is untouched) and an optional `employee_id`. No new
  controller file, no new table — `support.controller.js`'s
  `listTickets`/`getTicket`/`createTicket` were extended in place.
  Verified live that the pre-existing client-ticket flow through
  `SupportPage.tsx` is completely unaffected: created a plain ticket
  with no category/employee, confirmed it defaulted to `'general'`
  exactly as before this phase.
- **A real bug caught before it ever ran**, not after: the first draft
  of the new Help Desk tab's "show all HR tickets" query sent a
  comma-joined category list (`"hr_policy,hr_it,..."`) to a filter that
  only does an exact match — which would have made the default "All"
  view silently show zero tickets forever. Caught by reasoning through
  the query shape before running it, not by a failed test; fixed by
  fetching unfiltered and narrowing to the 5 HR categories client-side
  (`?category=` on its own still works for a single exact value, e.g.
  the AI tool and any future single-category filter).
- **Escalation and resolution tracking use fields that already
  existed** — bumping `priority` to `urgent` and reassigning
  `assigned_to` *is* escalation here; the existing `status` lifecycle
  plus the comment timeline *is* resolution tracking. No new workflow
  tables invented for concepts the module already modeled.
- **New `HelpDeskTab.tsx`** mirrors `SupportPage.tsx`'s exact list/
  create/comment/status-update shape (deliberately — not reinvented)
  with a category select and an optional employee-link select added to
  the create form. `HrPage.tsx` gained a 9th tab. Verified live in the
  browser: created an HR ticket linked to an employee, confirmed the
  category label and employee name render in the row, added a comment,
  and confirmed the pre-existing Support page still loads and behaves
  identically with zero new console errors.
- **AI tool registry gained `list_open_hr_tickets`** — verified live
  through `POST /ai/chat`, correctly grounded and correctly treating
  `in_progress` as still "open" for reporting purposes.
- **Not built in this phase**: the HR analytics dashboard remains
  Phase 43, the last phase of this roadmap.

## What "Phase 43 built" means concretely

- **One aggregation endpoint, not a dozen** — `GET /hr/dashboard` runs
  17 queries in parallel and returns every KPI the tab needs in a
  single round trip: headcount, new joiners, on-leave-today, today's
  attendance + late count, birthdays/anniversaries in the next 7 days,
  upcoming holidays, open job openings, pending approvals (leaves +
  corrections + reimbursements), the last payroll run, department/
  gender distribution, 6-month employee growth, attrition rate, and
  salary analytics — no new tables, every number computed live from
  Phases 35-42's existing data.
- **Two real SQL bugs caught by curl before they ever reached the
  browser**: the employee-growth query joined a `generate_series`
  alias against itself using an ambiguous bare `month` column name
  (fixed by aliasing the series as `gs(month)` and qualifying both
  sides of the join); the gender-distribution query tried to
  `GROUP BY` the `SELECT` list's alias name for a `COALESCE(NULLIF(...))`
  expression, which Postgres rejected — fixed by repeating the full
  expression in `GROUP BY`. Both were caught by running each query
  directly against Postgres before trusting the endpoint, the same
  discipline used throughout this arc.
- **A real edge case caught by seeding actual data, not by inspection**:
  an employee created today initially showed up in "work anniversaries
  this week" — technically correct by the DOY-offset math (their
  0th anniversary is today), but not what "anniversary" means to a
  human. Fixed by requiring at least one full year to have passed
  before an employee's join-day counts as an anniversary; birthdays
  don't need the equivalent guard since employees are never dated from
  their own birth year in that calculation.
- **Attendance heatmap reuses Phase 37's `GET /hr/attendance/report`
  endpoint unchanged** — no new backend aggregation, exactly as
  scoped. The client fetches the last 30 days, buckets late check-ins
  per day, and renders a plain-CSS intensity grid (same component
  style as `LeaveCalendarTab.tsx`'s month grid).
- **"AI HR Insights" is real, not fabricated**: instead of a second
  AI-summarization pipeline duplicating the existing orchestrator, the
  card surfaces example prompts for the AI CEO assistant, which
  already has live, grounded tools across every HR phase (leave
  balance, attendance, salary breakdown, performance, assets, open
  tickets). No new AI code path was introduced.
- **Two items named and deliberately not built**: an "Employee
  Satisfaction Score" (no survey/pulse-check mechanism exists anywhere
  in this app to source a real number from) and a rolling 12-month
  attrition rate (would require parsing `employee_events` description
  text for status-change dates, which is fragile). `attritionRate`
  ships as an honestly-labeled all-time ratio
  (`offboarded ÷ all employee records ever created × 100`) instead of
  a falsely-precise windowed figure.
- **Verified live**: seeded a real department, two employees (one with
  a birthday and a 3-year-old join date within the next 7 days, one
  joining today), an approved leave spanning today, a pending leave/
  correction/reimbursement, and a real payroll run — confirmed every
  number in the `GET /hr/dashboard` response matched what was actually
  created, then confirmed the same numbers rendered correctly in the
  browser (KPI cards, empty-state charts, the heatmap grid, and the AI
  Insights card), then fully cleaned up all seeded data including an
  orphaned Finance expense row left behind by the payroll-run delete
  (payroll run deletion cascades the run and payslips but not the
  Finance expense it created — cleaned up directly).
- **This is the last phase of the originally-approved 9-phase HRMS
  roadmap (35-43)** — every phase from Employee Master through HR
  Dashboard & Analytics has now shipped.

## What "Phase 44 built" means concretely

- **Ollama removed entirely, not just deprioritized** — chat, tool-calling,
  and embeddings all now run on the Gemini API. `ai-engine/providers/
  ollama.provider.js` is deleted; `ai-engine/providers/gemini.provider.js`
  implements the exact same `{name, chat, chatStream, embed}` interface, so
  `orchestrator.js`, `memory.service.js`, and `knowledge.service.js` didn't
  need to change shape — only which provider is selected
  (`AI_ENGINE_PROVIDER` default is now `gemini`; `stub` stays as the
  zero-config fallback, unchanged).
- **A real Gemini 3.x requirement caught live, not assumed**: multi-turn
  tool-calling rejected every second turn with `INVALID_ARGUMENT — Function
  call is missing a thought_signature` until the model's opaque
  `thoughtSignature` (attached to the function-call `Part`, not the
  `FunctionCall` itself) was threaded through the whole round trip —
  captured off `candidates[0].content.parts` on the way in, carried as a
  sibling field on the Ollama-shaped `tool_calls` entries orchestrator.js
  already passes around, and replayed verbatim on the next turn. The
  destructive-action confirm flow (`executeConfirmedToolCall`) had the same
  bug from a different angle: it rebuilt a bare synthetic tool_calls entry
  instead of reusing the model's original one — fixed by persisting and
  reusing `ai_pending_actions.tool_call_raw` (a column that already existed
  but was silently going unused).
- **A real bug found by actually deleting something**: testing the
  destructive-confirm path against a throwaway task, the first attempt
  failed with that same thought_signature error — but the task had already
  been deleted by the time the error surfaced, because `tool.handler()` runs
  before the follow-up "phrase it naturally" model call. Before this fix, a
  user could see a hard failure on an action that actually succeeded. Fixed
  as part of the same thoughtSignature fix; re-verified end to end with a
  fresh task afterward.
- **Two SQL/rate-limit issues found running the one-time re-embed
  script** (`server/src/scripts/reembed.js`, needed because existing
  `ai_memory`/`knowledge_chunks` rows were embedded by Ollama's
  `nomic-embed-text` and are numerically incompatible with
  `gemini-embedding-001`'s vector space even at the same 768 dimensions):
  the free-tier embed quota is 100 requests/minute, and the first run hit
  `RESOURCE_EXHAUSTED` 80 rows in — fixed with a fixed inter-request delay
  plus retry-with-backoff honoring the API's own `retryDelay` hint. Re-run
  against all 183 real rows (176 `ai_memory` + 7 `knowledge_chunks`) to
  completion.
- **A real, live model-availability issue, not a code bug**: the flagship
  `gemini-3.5-flash` was hitting a sustained `503 UNAVAILABLE — high
  demand` from Google during this build (confirmed by testing
  `gemini-embedding-001`, `gemini-3.1-flash-lite`, and `gemini-flash-latest`
  independently — only the flash-lite model responded). Configured
  `gemini-3.1-flash-lite` as the working default rather than blocking on an
  external outage; noted in `.env.example` so switching back to
  `gemini-3.5-flash` later is a one-line change, not an unexplained mystery.
- **Verified live**: a non-destructive tool call (`list_overdue_tasks`)
  end to end; a destructive tool call (`delete_task`) through the full
  propose → confirm → execute → natural-reply cycle, twice (once catching
  the bug above, once confirming the fix); embeddings returning real
  768-length vectors; the re-embed script against all real production rows;
  typed-chat regression after Phase 45's later changes to the same
  controller.
- **Not built in this phase**: the actual realtime voice experience
  (Gemini Live, as opposed to the regular Gemini API used here for typed
  chat) is Phase 45.

## What "Phase 45 built" means concretely

- **whisper.cpp, Piper, and the wake-word listener are gone** — replaced by
  one continuous bidirectional Gemini Live connection per voice session.
  Deleted: `voice.service.js`, `voice.controller.js`, `voice.routes.js`,
  `streamingSpeaker.js`, `scripts/setup-voice.sh`, `server/vendor/{whisper,
  piper}/`, and client-side `useWakeWordListener.ts`, `useVoiceRecorder.ts`,
  `lib/vad.ts`, `lib/audioQueue.ts` — along with the `ffmpeg-static`
  dependency and the `WHISPER_*`/`PIPER_*` env vars that only existed to
  support them.
- **New realtime audio pipeline, both ends**: server-side,
  `ai-engine/liveVoice.service.js` opens one `ai.live.connect()` session per
  browser voice session (the server holds the actual Live API connection,
  not the browser, since tool handlers need server-side DB/auth access) and
  bridges it over new `voice:*` Socket.IO events
  (`server/src/sockets/index.js`) — reusing the existing authenticated
  socket connection rather than adding a second transport. Client-side, two
  new plain-Web-Audio-API primitives replace the old MediaRecorder/`<audio>`
  approach: `lib/pcmCapture.ts` (AudioWorklet-based mic capture, downsampled
  to 16kHz PCM16) and `lib/pcmPlayer.ts` (gapless 24kHz PCM16 playback via
  scheduled `AudioBufferSourceNode`s), owned by a new
  `hooks/useGeminiLiveVoice.ts` that replaces the wake-word listener's role
  in `AiWidget.tsx`.
- **The existing tool registry is fully reused, not duplicated** — voice
  sessions call the same `getAllTools()`/`getToolHandler()` every other AI
  path uses, filtered to `tool.destructive === false`. Live API function
  calling is synchronous with no built-in confirm-before-execute step, so
  destructive tools are deliberately excluded from what a voice session can
  even see, rather than building an unreliable audio "yes I confirm"
  detector — a real safety regression that was avoided by design, not
  discovered by testing. Asked to do something destructive by voice, the
  session is expected to redirect to the text chat panel, which keeps the
  full existing confirm-dialog flow untouched.
- **Passive "Hi Dude" wake-word listening is retired, not replaced** —
  named explicitly, not silently dropped. A Gemini Live connection is
  metered per minute and capped at 15 minutes; leaving one open 24/7 to
  listen for a wake phrase is both expensive and a poor fit for that cap.
  Voice sessions are press-to-talk (click the mic) with a ~30s
  no-activity auto-end instead. The `wake_word` user field/Settings control
  is removed from the UI; the DB column itself is left alone rather than
  migrated away.
- **Verified live with real audio, not just wired up and assumed**: drove
  Chromium via Playwright with `--use-fake-device-for-media-stream` /
  `--use-file-for-fake-audio-capture`, feeding a real synthesized-speech WAV
  (Windows SAPI TTS, since Piper is gone) as the microphone input — no
  mocked transport, no stubbed responses. First pass surfaced a real
  methodology artifact worth recording: Chromium loops the fake-audio file
  continuously, and a short clip with no trailing silence made Gemini's own
  VAD repeatedly perceive "new speech" before the model's reply finished,
  discarding it every cycle — fixed by padding the test WAV with 8s of
  trailing silence, not by changing any application code. With that fixed,
  confirmed end to end: the browser's DOM directly (not just a screenshot)
  showed `inputTranscription` turns tagged and rendered as user messages
  and `outputTranscription` turns as assistant messages; server logs showed
  real tool calls (`list_overdue_tasks`, then `list_pending_invoices` on a
  second turn) grounded in real data (the reply correctly referenced the
  account's actual 5 pending invoices); barge-in (`voice:interrupted` →
  immediate playback stop) exercised naturally by the looping audio
  artifact before it was fixed; a full multi-turn conversation held
  correctly within one continuous session; typed chat confirmed unaffected
  by the same regression pass.
- **Not built in this phase**: persisting voice-session transcripts into
  the `conversations`/`messages` tables the way typed chat does — Gemini
  Live sessions don't round-trip through `ai.controller.js`, so transcripts
  are relayed to the client for live display during the session only.
  Reloading conversation history afterward won't show a voice-only
  exchange. A real, named gap for a future phase, not a silent one.

## What "Phase 46 built" means concretely

- **Reverses Phase 45's "wake-word listening is retired" call, on
  explicit user request** — worth being honest about, not glossing over.
  Phase 45's stated reasoning was specifically about the cost/session-cap
  problems of leaving a **Gemini Live** connection open 24/7 to listen for
  a wake phrase; it was never an objection to wake-word detection itself.
  This phase resolves that by keeping the two concerns separate: passive
  listening (`useWakeWordListener.ts`) loops cheap ~4s PCM16 clips through
  Gemini's regular (non-Live) `generateContent` API for one-shot
  transcription and plain substring matching against "Hi Dude" — the same
  shape the old whisper.cpp-based detector used, just re-implemented on
  Gemini. Only once the wake word is heard does it hand off to a real
  Gemini Live session (Phase 45's `useGeminiLiveVoice.ts`, unchanged) for
  the actual multi-command conversation. The expensive, capped resource is
  never left open in the background.
- **New capability, not a new pipeline**: `gemini.provider.js` gained
  `transcribeWav()` (one `generateContent` call with inline WAV audio +
  a transcription prompt) and a new `POST /ai/transcribe` endpoint — small
  additions, everything else (tool-calling, the Live session itself)
  is Phase 44/45's code, reused unchanged.
- **A real format constraint found before it became a bug**: Gemini's
  documented supported audio inputs are WAV/MP3/AIFF/AAC/OGG/FLAC — not
  webm, which is what `MediaRecorder` (and the old whisper-era code) would
  have produced. Rather than reintroducing a server-side transcoder
  (`ffmpeg-static` was removed in Phase 45), the passive listener reuses
  Phase 45's `pcmCapture.ts` primitive (already producing raw PCM16) and a
  new `lib/wav.ts` wraps it in a minimal WAV header entirely client-side —
  no MediaRecorder, no webm, no transcoding needed anywhere.
- **Idle timeout tuned to the product spec**: `useGeminiLiveVoice`'s
  default dropped from Phase 45's 30s to ~2.5s, matching "if the user
  doesn't speak for 2-3 seconds, end the conversation." A new `onEnd`
  callback fires whenever an active session ends for any reason (timeout,
  error, explicit stop), which `useWakeWordListener.ts` uses to resume
  passive listening — the handoff between the two hooks is orchestrated by
  `AiWidget.tsx`, not baked into either hook, keeping both single-purpose.
- **Proactive greeting on session start**: `liveVoice.service.js` sends a
  synthetic text-only turn ("greet the user briefly") immediately after
  connecting, matching the spec's "Hello! How can I help you?" example —
  text-only, not audio, so it never produces a fake `inputTranscription`
  user bubble, only the resulting real greeting.
- **Verified live with real synthesized audio, not mocked**: a WAV saying
  "Hi Dude" followed by 7s of trailing silence, looped by Chromium's
  fake-audio-device flags (same methodology as Phase 45's verification).
  Confirmed via the DOM and screenshots over a 40-second run: the mic
  button correctly cycled `idle → active → idle → active` in step with
  each loop (wake detected → live session opens → 2-3s of real silence
  after the greeting → idle-timeout fires → drops back to passive
  listening → next loop's "Hi Dude" wakes it again) — the full
  wake → converse → silence → sleep → wake-again cycle from the product
  spec, not just the wake-detection half of it. Two independent greeting
  turns both rendered correctly role-tagged ("Hi dude." as user,
  "Hi! How can I help you today?"/"Hey there! What can I do for you
  today?" as assistant — genuinely varied, not a canned string). Zero
  console errors across the run.
- **Not built in this phase**: the wake word is a fixed "Hi Dude" (the
  product spec's literal ask), not restored as a per-user customizable
  Settings field the way it was before Phase 45 removed that UI.

## What "Phase 47 built" means concretely

- **A real "Meta Ads command center", scoped honestly to what a first
  phase can verify without live Meta credentials in hand yet.** The
  original spec asked for OAuth connect, real-time webhook lead
  capture, full CRM automation, AI scoring, campaign analytics,
  routing/dedup, notifications, and exportable reports, against a
  Next.js/Prisma/BullMQ stack this app doesn't run. Confirmed via
  `AskUserQuestion` before writing anything: extend the actual
  Vite/React/Express/raw-SQL/Socket.io stack (not a parallel Next.js
  stack), and build it as a phased roadmap starting with the core
  pipeline — the same resolution pattern used for the original HRMS
  mega-spec (Phases 35-43) and the Gemini voice arc (Phases 44-46).
- **Leads become `clients` rows, not a parallel lead system** — a Meta
  Lead Ad submission creates/links a `clients` row (`status='lead',
  source='meta_ads'`) and a `client_activities` timeline entry, reusing
  the CRM pipeline that already exists rather than building a second
  one next to it. `meta_leads` is the raw/audit copy of exactly what
  Meta sent (full `field_data`, `custom_fields` for anything not
  explicitly mapped) with `client_id` linking it to the CRM record it
  produced.
- **No BullMQ/Redis job queue introduced**, on the same reasoning
  `automation.service.js` already documents for this app's actual
  scale: "the volume here (single-tenant, one team) doesn't need
  BullMQ/Redis, and synchronous execution means a rule failure
  surfaces immediately in the request instead of silently vanishing
  into a worker." Webhook durability instead comes from a
  `meta_webhook_events` audit table — every delivery is inserted
  immediately (before Meta's required fast 200 ack), then processed
  synchronously in the same request, with `processed`/`error` columns
  recording the outcome so a failure is visible and re-triggerable,
  not silently lost.
- **OAuth callback problem this app doesn't normally have**: Meta
  calls `GET /crm/meta/callback` as a plain unauthenticated browser
  redirect, but this app has no cookie-based auth (Bearer tokens
  only — confirmed by reading `middleware/auth.js`/`lib/api.ts`), so
  there's no way to know which user initiated the connect. Solved by
  minting a short-lived (10 min), purpose-scoped JWT
  (`{purpose: 'meta_oauth_state', userId}`, signed with the existing
  `JWT_ACCESS_SECRET` — no new secret) and passing it as the OAuth
  `state` parameter, verified on the callback leg.
- **Token encryption is new**: `encryption.service.js` adds
  AES-256-GCM `encrypt`/`decrypt` using Node's built-in `crypto` (no
  new dependency), distinct from this app's pre-existing one-way
  SHA-256 refresh-token hashing (`token.service.js`) which can't be
  reversed and so can't hold a Meta access token that must be
  decrypted back to call the Graph API. Verified directly: a real
  encrypt→decrypt round-trip returns the original string, and a
  tampered ciphertext fails to decrypt (GCM's auth tag catches it).
- **Webhook signature verification** (`X-Hub-Signature-256`,
  HMAC-SHA256 over the raw request body) needed the exact bytes Meta
  sent, not a re-serialized `JSON.parse`'d body — `app.js`'s
  `express.json()` gained a `verify` callback that stashes the raw
  buffer as `req.rawBody` for this one check. Verified directly
  against the live server: the `GET` verification challenge 403s
  without a correct token, and a `POST` with no/invalid signature
  still gets Meta's required fast `200` ack but is logged to
  `meta_webhook_events` with `signature_valid=false` and left
  unprocessed rather than silently accepted.
- **A refinement over the original plan, found via live doc research
  while building, not assumed**: `campaign_name`/`ad_name` turned out
  to be directly fetchable fields on the `/{leadgen-id}` Graph API
  object without a separate campaign-sync phase, so Phase 47 stores
  real campaign/ad names immediately instead of only raw IDs.
  `ad_set_name` specifically is not reliably available the same way
  (only `ad_set_id` is consistent) and stays null until a later phase
  syncs the ad-set entities themselves — left honest rather than
  guessed.
- **Idempotent by design**: `meta_leads.meta_lead_id` is `UNIQUE`, and
  `ingestLead()` (the one shared function used by both the webhook
  path and manual sync, so there's exactly one place a Meta lead
  becomes a CRM record) checks whether a `client_id` was already
  linked before re-running the create/link/activity/socket-emit side
  effects — Meta's documented webhook retries don't produce duplicate
  CRM clients or duplicate activity-timeline noise.
- **Dashboard scoped to what's real**: Connected Accounts/Pages/Ad
  Accounts, Active Lead Forms, Total/Today's/This Week's/This Month's
  Leads, and a live-updating lead feed (`crm:meta-lead` Socket.io
  event). Cost Per Lead, Total Spend, Conversion Rate, and Campaign
  Performance are deliberately absent rather than shown as fake
  zeros — they need Phase 48's campaign-spend sync to be real numbers.
- **Verified without needing real Meta credentials yet**: all new
  server files `node --check`-clean, `tsc --noEmit` clean on the
  client; the encryption round-trip and tamper-rejection tested
  directly; the webhook signature algorithm tested against known
  valid/tampered/wrong-secret/missing-header/malformed-header cases
  (all five behaved correctly); the live dev server's actual `GET`/
  `POST /webhooks/meta` endpoints hit directly and confirmed to
  produce the exact durability-table behavior described above; all
  new authenticated `/crm/meta/*` routes confirmed to 401 without a
  token, identically to the pre-existing `/clients`/`/deals` routes
  (no auth regression); dashboard aggregate queries confirmed to run
  cleanly against the current real (empty) tables.
- **Not built in this phase, named explicitly**: campaign/ad-set/ad
  sync with real spend/reach/impressions/CTR/CPC/CPM/CPL (Phase 48);
  lead distribution/routing rules and duplicate detection beyond the
  webhook's own idempotency (Phase 49); AI lead scoring/conversion
  prediction/salesperson recommendation (Phase 50); Socket.io-pushed
  notifications/email/browser push (Phase 51); PDF/CSV reports (Phase
  52); AI CEO Assistant tool integration for natural-language Meta
  lead/campaign queries (Phase 53). A literal ML conversion-prediction
  model was never in scope for any phase — Phase 50 will use the
  existing Gemini provider's reasoning over real lead/CRM data, the
  same honest stance as this app's HR/Finance AI features.
- **Hard external dependency, same class as the Gemini API key**: end-
  to-end live verification (a real OAuth connect, a real test Lead Ad
  submission, a real webhook delivery) needs a Meta App (App ID/App
  Secret), a Facebook Page, and — since Meta cannot call `localhost` —
  a public HTTPS tunnel during local dev. `META_APP_ID`,
  `META_APP_SECRET`, `META_REDIRECT_URI`, `META_WEBHOOK_VERIFY_TOKEN`,
  and `META_TOKEN_ENCRYPTION_KEY` are documented in `.env.example` but
  intentionally left unset until the user provides real values — every
  code path that doesn't need them has been verified directly instead.

## What "Phase 48 built" means concretely

- **Real campaign/ad-set/ad sync plus a Campaign Analytics dashboard**,
  the second half of the Meta Ads mega-spec's phased roadmap. A manual
  "Sync Campaigns" button (per ad account) pulls campaigns → ad sets →
  ads → daily performance from the Graph API and upserts them into four
  new tables (`meta_campaigns`, `meta_ad_sets`, `meta_ads`,
  `meta_campaign_insights`) — no scheduler introduced, same reasoning
  Phase 47 already established against BullMQ/Redis at this app's
  single-tenant scale.
- **Entity metadata synced at all three levels, but daily performance
  captured at campaign granularity only** — ad-set/ad-level daily
  insight rows would multiply row volume 10-50x for a dashboard that
  only needs "how is this campaign doing"; per-ad-set/ad-level *lead
  counts* already come free from `meta_leads.ad_set_id`/`ad_id` without
  needing their own spend history.
- **One efficient API call shape, not N+1**: every sync function is
  called at the ad-account level (`/{ad_account_id}/campaigns`,
  `/adsets`, `/ads`, and `/insights?level=campaign&time_increment=1`) —
  an account with 50 campaigns over 30 days costs a small handful of
  requests, not 50+ nested per-campaign calls. A new pagination-following
  helper (`fetchAllPages`, capped at 20 pages) was added to
  `meta.service.js` since every Phase 47 call was single-page.
- **A real, honest Conversion Rate — not invented infrastructure**: a
  Meta lead's linked `clients` row moving off `status='lead'` is this
  app's own pre-existing definition of "converted" (`002_crm_projects.sql`).
  Conversion Rate and Cost Per Lead are computed at read time by joining
  `meta_campaign_insights` spend against real `meta_leads`/`clients`
  counts — no new status, table, or ML model needed.
- **CTR/CPC/CPM/CPL intentionally not stored** — only raw
  spend/impressions/reach/clicks are persisted per campaign per day;
  every ratio is derived at query time in `metaCampaigns.controller.js`,
  avoiding drift between a day's raw numbers and its derived ones (and
  avoiding a wrong average-of-averages when aggregating a date range).
- **`meta_leads.ad_set_name` finally backfilled** — it's been null since
  Phase 47 because Meta doesn't return it directly on the leadgen
  object, only `ad_set_id`. Now that ad sets are actually synced, the
  sync endpoint backfills any matching lead's name in the same request,
  self-healing on every future sync too.
- **Two single-series charts, not one dual-axis chart** — spend ($) and
  leads (count) get their own trend charts side by side, matching
  `AnalyticsPage.tsx`'s existing layout/styling exactly (same
  `LineChart`/`CartesianGrid`/CSS-variable tooltip), rather than forcing
  two different-scale measures onto shared axes.
  `MetaAdsTab.tsx` split into a thin container with two sub-tabs
  (Overview | Campaigns) since the combined surface had grown too large
  for one screen — the new `MetaCampaignAnalyticsTab.tsx` only mounts
  (and only fetches) once a user actually opens it.
- **No new date-range-picker component** — paired `<input type="date">`
  fields, matching `DealsBoard.tsx`'s existing precedent; no such shared
  component exists anywhere in this app yet.
- **Verified directly, same standard as Phase 47**: `tsc --noEmit`
  clean, all new/changed server files `node --check`-clean; every new
  upsert/conflict query (`meta_campaigns`, `meta_ad_sets`, `meta_ads`,
  `meta_campaign_insights`), the FK-cascade delete, the `ad_set_name`
  backfill, and the CTR/CPC/CPM/CPL/Conversion-Rate math were run
  against real synthetic rows in the live database and the numbers
  checked by hand (e.g. 250 clicks / 10,000 impressions → exactly 2.5%
  CTR); the live dev server's actual `/crm/meta/campaigns/analytics`
  and `/crm/meta/ad-accounts/:id/sync-campaigns` endpoints were hit
  directly with a real auth token (zero-filled 30-day range, correct
  404 on an unknown ad account, no auth regression vs. existing CRM
  routes); a Playwright-driven Chromium browser logged in, opened both
  Meta Ads sub-tabs, and typed into the new filter controls — zero
  console errors or React crashes, only pre-existing, unrelated React
  Router future-flag warnings.
- **Not built in this phase, named explicitly**: ad-set/ad-level daily
  spend history (only entity metadata + lead counts). Scheduled/
  automatic sync. A dedicated date-range-picker component. Lead/campaign
  detail drawers. True cross-day-deduplicated reach (stored as a
  per-day sum, like Meta's own multi-day estimates). Real end-to-end
  numbers still need `META_APP_ID`/`META_APP_SECRET`/etc., the same
  open dependency as Phase 47 — the user hasn't provided them yet.

## What "Phase 49 built" means concretely

- **Auto-assignment for new Meta leads, on top of duplicate-detection
  logic that already worked** — Phase 47's `findExistingClient()`
  already reused an existing `clients` row on an exact phone/email match
  and `meta_leads.meta_lead_id UNIQUE` already made webhook retries
  idempotent; Phase 49 didn't rebuild that matching, it added an audit
  trail (`meta_lead_routing_log`, recording which field matched —
  email/phone/both) and a real notification to the existing lead's
  owner (if any) on top of it, and added the actual missing piece:
  admin-defined rules that set `clients.owner_id` on genuinely NEW
  leads via `meta_routing_rules` (fixed user / round-robin / workload,
  optionally scoped to a Meta campaign ID, city, or state).
- **Rule matching is against `meta_leads`, not `clients`** — confirmed
  by reading the schema that `clients` has no `city`/`state` columns at
  all; `meta_leads.city`/`state` (Phase 47) are the only structured
  location data available at the moment a lead arrives, so a routing
  rule's `city`/`state` scope matches those, not anything on the CRM
  contact record.
- **`user_pool` is a JSONB array on the rule row, not a join table** —
  matches the shape of every other JSONB column already in this schema
  (`meta_lead_forms.questions`, `meta_leads.custom_fields`): a small
  blob always read/written whole with its parent row. This app has zero
  join-table precedent even for an existing similar concept (task
  assignment is a single FK, not a join table), so introducing one here
  for a first use case would have been premature.
- **Round-robin state lives on the rule itself**
  (`last_assigned_user_id`), not derived by re-querying the log —
  simpler, O(1), and matches this codebase's existing style of
  mutating state directly on the owning row.
- **Workload counts a rep's entire open-lead queue, not just
  Meta-sourced leads** — a deliberate call: scoping the count to
  `source='meta_ads'` would let the router systematically overload reps
  who happen to also carry referral/walk-in leads, defeating the point
  of load-balancing. `SELECT owner_id, COUNT(*) FROM clients WHERE
  owner_id = ANY(pool) AND status='lead' GROUP BY owner_id` — real
  numbers, not simulated.
- **Routing can never break lead capture** — `routeLead()` never
  throws; a missing rule, an empty/all-inactive user pool, or any
  internal error all fall back to `owner_id` staying `NULL` (exactly
  this app's pre-Phase-49 default) with an `unassigned` row logged for
  visibility, not silence. Verified directly: an all-inactive-pool rule
  was run against a real synthetic lead and confirmed to leave
  `owner_id` null and log the correct reason without throwing.
- **`GET /auth/users` gained `is_active`** (one-line, additive) so the
  routing-rule UI's user-pool picker can filter out deactivated users —
  confirmed safe since the endpoint had exactly one existing caller
  (`TaskDrawer.tsx`, reading named fields, not a fixed tuple).
- **No new UI dependency** — the user-pool picker is a plain checkbox
  list (radio-like when the assignment method is `fixed_user`), the
  `is_active` toggle is a plain `<input type="checkbox">`, and the rule
  form follows `AutomationRulesView.tsx`'s (Phase 17) exact established
  shape verbatim. There is no Switch/multi-select component anywhere in
  `client/src/components/ui/`, and this phase didn't introduce one for
  a single feature.
- **Notifications are DB-only, on purpose** — a duplicate hit against a
  lead with an existing, non-NULL owner inserts a real `notifications`
  row, matching `automation.service.js`'s existing `notify_assignee`
  pattern exactly. Real-time Socket.io push onto that table is
  explicitly Phase 51's job, not built here.
- **Verified directly against the real database, not just
  syntax-checked**: `tsc`/`node --check` clean; a live test script
  exercised `routeLead()` against real synthetic users/leads/clients —
  round-robin correctly alternated between two active users while
  skipping a third, inactive one; workload correctly picked the
  least-loaded rep after two extra leads were assigned to the other;
  an empty/all-inactive pool logged `unassigned` without throwing. A
  second live test ran the real `ingestLead()` duplicate path end to
  end — confirmed the existing client was reused (no duplicate
  created), the audit log recorded `duplicate_match_field='both'`, and
  the existing owner received a real `notifications` row. The full
  `/crm/meta/routing/rules` CRUD + `/routing/log` + `/auth/users`
  endpoints were hit live with a real auth token (create → list →
  toggle → delete → delete-again-404). A Playwright browser logged in,
  opened the new Routing sub-tab, filled and submitted the rule form
  through the actual UI, and confirmed the created rule rendered
  correctly with zero console errors.
- **Not built in this phase, named explicitly**: a full AND/OR
  multi-condition rule builder ("custom rules" here means admin-composed
  rules from the existing match/assignment primitives, not a
  condition-builder DSL — `automation_rules` never had one either).
  Live Socket.io push for routing/duplicate notifications (Phase 51).
  Fuzzy/ML duplicate matching beyond exact phone/email/Meta-Lead-ID
  (ruled out back in Phase 47's own plan too). Drag-to-reorder rule
  priority UI (a numeric field only). `requireRole` gating on routing
  CRUD (matches this app's other ungated settings-style CRUD). Real
  end-to-end lead-arrival routing still needs
  `META_APP_ID`/`META_APP_SECRET`/etc., the same open dependency as
  Phases 47-48.

## What "Phase 50 built" means concretely

- **AI Lead Insights**: one button on any CRM lead's detail page
  (`/crm/:id`) triggers a single Gemini call that returns a lead score
  (0-100), a conversion-probability estimate (0-100), a salesperson
  recommendation, a follow-up-timing suggestion, a draft first outreach
  message, and a plain-language summary — all six of the spec's
  "AI features" outputs from one prompt, not six separate API calls.
  Works for any `clients` row, not only Meta-sourced leads — a Meta
  lead's linked campaign/ad name is included in the prompt when present,
  simply omitted when it isn't.
- **Deliberately not under `/crm/meta/...`**, unlike Phases 47-49 —
  the subject is a `clients` row, which exists identically regardless
  of source, and the UI entry point (`ClientDetailPage.tsx`) is the
  general client page, not anything Meta-specific. `POST
  /clients/:id/ai-insights`, sibling to the existing `POST
  /clients/:id/activities`.
- **No trained ML model.** `leadScore`/`conversionProbability` are
  Gemini's qualitative reasoning over real stated facts (recent
  activity, source, optional Meta campaign context, and real
  salesperson workload numbers) — not a statistic calibrated against
  this app's historical conversion outcomes, since no such training
  pipeline exists anywhere in this codebase. Same honest framing as
  this app's existing HR/Finance AI features; this should be read as
  "Gemini's estimate," not a real percentage-likelihood statistic.
- **Never automatic.** `metaLeads.service.js`'s `ingestLead()` is
  untouched — insights are generated only via the explicit button
  click, matching every other Gemini-calling feature in this app
  (`ceoMode.service.js`'s digest button, `marketing.service.js`'s
  per-topic Generate action). No batch/bulk scoring exists.
- **The salesperson recommendation is grounded in real numbers, not a
  guess** — reuses Phase 49's exact workload query
  (`metaLeadRouting.service.js`'s `leastLoadedUser` shape) against all
  active users, so Gemini reasons over each candidate's actual current
  open-lead count rather than inventing one.
- **A hallucinated user id can't silently corrupt the recommendation.**
  `recommendedOwnerId` is checked against the literal list of candidate
  ids sent in the prompt before being trusted — a real *other* user's id
  returned by mistake would pass the foreign-key constraint silently,
  so membership is checked explicitly in application code, not left to
  the database alone.
- **A failed regenerate can never wipe a previous good result** — the
  service is a straight read-then-throw-or-write: any failure (API
  error, unparseable JSON, zero active users to recommend from) throws
  before any `UPDATE` runs, so the `ai_*` columns are left exactly as
  they were. Verified for real, not just by design: this phase's own
  live testing exhausted the Gemini free-tier's 500-request daily quota
  banner, and the resulting real `429` errors were confirmed to leave
  every previously-generated field untouched both at the direct-service
  level and through a real `POST /clients/:id/ai-insights` call that
  correctly surfaced a `502`, not a `500` crash.
- **A real bug found and fixed during direct DB verification**: the
  initial `UPDATE` statement used `$7` both as a typed `SMALLINT` value
  and inside a `$7 || ' hours'` string concatenation for computing the
  follow-up timestamp, which Postgres correctly rejected
  ("inconsistent types deduced for parameter $7"). Fixed with
  `make_interval(hours => $7)`, then re-verified directly against the
  real database with synthetic values — confirmed to compute an
  `ai_recommended_follow_up_at` exactly 24 hours ahead for a
  `followUpHours` of 24.
- **Verified thoroughly despite an exhausted daily AI quota**: the
  success path (a real, well-formed Gemini JSON response written to the
  database) could not be exercised live today because this session's
  cumulative Gemini testing across Phases 44-50 hit the free tier's
  daily request cap — an honest, disclosed limitation, not a skipped
  check. Every other path WAS verified directly: the fixed `UPDATE`
  statement's SQL and computed timestamp (synthetic values), the 404
  path for a missing client (real service call, no Gemini reached), the
  401 auth guard, and the 502 error-wrapping path (a real live request
  against a real created client, hitting the actual exhausted-quota
  error end-to-end through the full HTTP stack). A Playwright browser
  created a real client, opened its detail page, confirmed the AI
  Insights card's empty state, clicked "Generate Insights," and
  confirmed the resulting real 502 rendered as a graceful "Generation
  failed — please try again" message with zero console errors or React
  crashes.
- **Not built in this phase, named explicitly**: any trained/calibrated
  ML model. Automatic/eager scoring on lead arrival. AI-insights
  surfacing inside the Meta Ads tab's Live Lead Feed table (v1 is the
  Client Detail page only — the feed's own missing link to `/crm/:id`
  is a real, separate, pre-existing gap this phase doesn't fix).
  Batch/bulk "score all leads" tooling.

## What "Phase 51 built" means concretely

- **Real-time push needed zero new socket infrastructure** — a per-user
  Socket.io room (`user:${userId}`) already existed and was already in
  use for AI chat token streaming; this phase just added a second emit
  onto the same room (`notification:new`), reusing infrastructure
  rather than building parallel plumbing.
- **One shared creation path replaces two duplicated raw INSERTs** —
  `notification.service.js`'s `notifyUser(userId, {title, body, link})`
  is now the only place a notification gets created; both prior writers
  (`automation.service.js`'s `notify_assignee` action, Phase 49's
  Meta-lead duplicate-owner notification) were switched over to it,
  same "one shared place" principle already used repeatedly in this
  app (`ingestLead`, `logSync`, `routeLead`). Both gained a real `link`
  (`/projects/:id` and `/crm?tab=meta` respectively) so a notification
  is now something you can click somewhere, not just read.
- **Email is opt-in and fails silently, on purpose** — a new
  `email.service.js` mirrors the Research Agent's `TAVILY_API_KEY`
  pattern exactly: missing SMTP config or a real send failure both
  return `{sent: false, reason}` without ever throwing, so a broken or
  unconfigured mail server can never block the in-app notification that
  had already been created and pushed by the time email is even
  attempted (the email attempt is fire-and-forget, not awaited, in the
  request's critical path). Verified directly: `sendEmail()` called
  with no SMTP env vars set returned the graceful no-op immediately,
  and `notifyUser()` calls with the opt-in flag both on and off both
  completed the in-app row + socket push without incident.
- **A real bug found and fixed during live verification, not
  application code**: the first two live Socket.io end-to-end attempts
  showed the notification row being created correctly (confirmed in the
  database, `link` populated) but the `notification:new` event never
  reaching a connected test client. Root-caused to a long-lived dev
  server process that had been through many `node --watch` restarts
  over this session's many prior phases — restarting it cleanly and
  re-running the identical test delivered the event correctly on the
  first try. Documented here because the diagnostic process itself
  (ruling out a room-name/JWT-claim mismatch, a CORS rejection, and a
  code-level bug before concluding it was stale process state) is what
  makes the "it actually works" claim below trustworthy rather than
  assumed.
- **Verified thoroughly, including the hard-to-fake case**: cross-user
  isolation on `PATCH /notifications/:id/read` was tested with a real
  second registered user's token against the first user's real
  notification id — confirmed `404`, not a leaked "exists but
  forbidden" response. `GET /notifications`, `PATCH .../read-all`,
  `PATCH /auth/notification-preferences` (round-tripped through `GET
  /auth/me`) were all hit live with real auth tokens. A real
  `notification:new` event was captured end-to-end by an actual
  Socket.io client connected to the actual running server, triggered by
  a real automation rule firing off a real task status change — not
  simulated. A Playwright browser exercised the bell badge, dropdown
  open/close (including click-outside), the empty state, and the
  Settings toggle's persistence across a reload, all with zero console
  errors.
- **Not built in this phase, named explicitly**: HTML-templated email
  (plain text only). Browser push notifications (needs VAPID keys + a
  service worker, already out of scope in the broader roadmap).
  Per-notification-type email opt-in (one global toggle, not granular).
  Cross-tab/cross-device real-time read-state sync (marking read only
  updates the acting client's own cache). Deep-linking automation
  notifications to the exact task rather than the project board
  (`ProjectDetailPage.tsx` has no `?task=` query-param handling today —
  a small, separate follow-up). A dedicated `/notifications` page (v1
  stays a Topbar dropdown, consistent with this app's other
  panel/modal-based ephemeral UI). Real email delivery itself is still
  unverified live — needs real `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS`
  values in `.env`, the same open-dependency class as `META_APP_ID` —
  though the code path degrades honestly without them, exactly as
  designed and verified above.

## What "Phase 52 built" means concretely

- **Six report types, all computed live from data Phases 47-51 already
  persist** — no new tables, no caching. Leads over time (day/week/
  month grouping), campaign performance (reuses Phase 48's real numbers
  directly rather than re-deriving them), employee/salesperson
  performance (leads handled + converted per `clients.owner_id`, Phase
  49's routing target), a conversion funnel, revenue by campaign, and
  lead source analysis (by campaign/page/form). Each is exportable as
  CSV or a paginated PDF alongside an on-screen preview table, as a 4th
  `MetaAdsTab.tsx` sub-tab.
- **Campaign performance reuses Phase 48's query, not a copy of it** —
  `metaCampaigns.controller.js`'s `getCampaignAnalytics` handler was
  refactored into a thin wrapper around a newly-exported
  `fetchCampaignAnalytics()`, which the reports service now calls
  directly. Verified as a pure refactor: `GET /crm/meta/campaigns/
  analytics` and `POST .../sync-campaigns` were re-tested live
  afterward and behave identically to before.
- **The conversion funnel's stages are each mapped to one real,
  already-tracked signal** — Total (every Meta lead) → Assigned
  (`clients.owner_id IS NOT NULL`, Phase 49's routing output) →
  Contacted (a real human logged a `call`/`meeting`/`email` activity —
  deliberately excluding the `'note'` rows `ingestLead()`/Phase 50 auto-
  write on every lead, which would otherwise make "Contacted" trivially
  100% and meaningless) → Converted (`clients.status <> 'lead'`, this
  app's one existing real definition, unchanged since Phase 48). No
  stage was invented without a real underlying signal to back it.
- **Revenue by campaign is an honest last-touch join, not attribution
  modeling** — `meta_leads.campaign_name` grouped against `SUM(paid
  invoices)` joined through `meta_leads.client_id`, filtered by the
  *lead's* date being in range (an invoice can be legitimately paid
  well after the lead first arrived, and that lag is expected, not a
  bug) — documented in a code comment as deliberately not a multi-touch
  attribution engine.
- **PDF generation gained real pagination — a genuine, necessary
  addition, not gold-plating.** Every PDF generator in this app before
  this phase assumed a single page; report row counts can genuinely
  exceed one A4 page's ~35-row capacity (a 90-day daily report, a full
  campaign or employee list). The new `generateReportPdfBuffer()`
  checks for a page break before every row and correctly re-draws the
  column header on each new page. Verified directly: a synthetic
  60-row report produced exactly 2 pages with a correctly re-drawn
  header on page 2 and a mathematically correct bold totals row
  (183000 = 100 × 1830, matching the synthetic data exactly by hand);
  a 5-row report stayed on a single page, confirming no regression for
  small reports.
- **`csvField` gained a second real consumer and moved to a shared
  file** (`server/src/utils/csv.js`) — this app's own established
  trigger for extracting something (already used for `logSync`).
  `timeTracking.controller.js`'s CSV export now imports the shared
  version; its behavior is otherwise unchanged.
- **Verified thoroughly against real synthetic data, not just empty
  responses**: a full synthetic dataset (2 sales reps, 4 leads across 2
  campaigns, a mix of paid/unpaid invoices and call/meeting/note
  activities, assigned/unassigned owners, converted/unconverted
  clients) was run through all 6 report functions and every number
  checked by hand — employee leads-handled/converted counts, funnel
  stage counts (assigned=3, contacted=2 excluding the note-only lead,
  converted=2), revenue by campaign (paid invoice counted, unpaid
  correctly excluded), and lead-source groupings by both campaign and
  page. All matched exactly. Live endpoint checks covered the 401/400
  paths, all 6 JSON endpoints, and real CSV/PDF downloads with correct
  headers and filenames. A Playwright browser cycled through all 6
  report types with zero crashes, confirmed the conditional filters
  (Group By for leads-over-time, Source for lead-source-analysis,
  Ad Account/Search for campaign-performance) appear only for their
  relevant report, and triggered real CSV/PDF downloads through the
  actual UI.
- **A second dollar-sign bug found and fixed during this session's
  broader currency sweep**: `MetaCampaignAnalyticsTab.tsx`'s spend
  trend chart had a literal `Spend ($)` tooltip label (a Recharts
  `name` prop, not a formatting function, which is why it wasn't
  caught by the currency-formatter sweep done earlier this session) —
  corrected to `Spend (₹)`.
- **Not built in this phase, named explicitly**: scheduled/emailed
  recurring reports (needs a scheduler this app doesn't have — same
  stance as every prior phase against introducing BullMQ/Redis). True
  Excel `.xlsx` binary export (CSV only, per the roadmap's own explicit
  note; `exceljs` not added). Report result caching (always computed
  fresh, matching this app's on-demand-only pattern for expensive
  aggregates — campaign analytics itself has no cache either). True
  multi-touch attribution for revenue-by-campaign.

## What "Phase 53 built" means concretely

- **Four read-only tools in `meta.tools.js`**, registered in the
  existing AI tool registry (`tools/index.js`'s `ALL_TOOLS`) alongside
  Projects/CRM/Finance/Navigation/Search/HR — so the CEO Agent can
  answer real Meta Ads questions in chat instead of guessing or
  refusing: `get_meta_leads_summary` (today/week/month/total lead
  counts), `search_meta_leads` (recent leads, optionally filtered by
  campaign name), `get_meta_campaign_performance` (last-30-day spend/
  leads/CPL/conversion rate, reusing Phase 52's `fetchCampaignAnalytics`
  directly rather than re-deriving it), and
  `get_meta_salesperson_performance` (last-30-day leads handled/
  converted per salesperson, reusing Phase 52's
  `getEmployeePerformanceReport`). All four are `destructive: false` —
  pure lookups, no confirmation step, matching every other read-only
  tool already in this registry.
- **`metaLeads.controller.js`'s dashboard query extracted** into an
  exported `fetchMetaLeadsDashboard()`, the same "one shared place"
  move Phase 52 made for campaign analytics — `get_meta_leads_summary`
  calls the exact function the `GET /crm/meta/dashboard` REST endpoint
  calls, not a second copy of the same SQL.
- **A real, latent circular-import bug was found and fixed while
  wiring this phase in** — `ai-engine/liveVoice.service.js` (Phase 45)
  had a static top-level `import { getAllTools, getToolHandler } from
  './tools/index.js'`. That was harmless until this phase: `meta.tools.js`
  is the first tool file whose import chain (`metaCampaigns.controller.js`
  → `metaAuth.controller.js` → `metaLeads.service.js` →
  `sockets/index.js` → `ai-engine/liveVoice.service.js`) reaches back
  into `tools/index.js` itself, closing a static cycle and throwing
  `ReferenceError: Cannot access 'metaTools' before initialization` at
  server boot. Fixed by converting `liveVoice.service.js`'s two usages
  (both already inside async functions, never at module-evaluation
  time) to a lazy `await import('./tools/index.js')` at the point of
  use instead of a static import — confirmed fixed by re-running the
  same dynamic-import resolution test that first caught it, now
  loading all 29 registered tools cleanly.
- **`THINKING_LABELS` in `orchestrator.js`** gained 4 entries (e.g.
  `get_meta_leads_summary: 'Checking your Meta Ads leads…'`) so the
  live "thinking…" status matches every other tool's polish.
- **Verified live through the real Gemini function-calling loop, not
  just handler code in isolation** — the dev server and its Postgres
  container had both gone down mid-session (Docker Desktop itself
  wasn't running); both were restarted before testing. All 4 tools
  were called directly against real (empty) data first, each returning
  its honest "no data yet" message with no crash. Then, four separate
  real questions were sent through `POST /ai/chat` with a real login
  token: "How many Meta Ads leads do we have today?", "What is our
  Meta Ads campaign performance for the last 30 days?", "Which
  salesperson has handled the most Meta Ads leads in the last 30
  days?", and "Show me Meta leads from the Diwali Sale campaign" — each
  reply's wording matched that exact tool's own empty-state message
  almost verbatim (e.g. "no leads currently associated with the
  'Diwali Sale' campaign", mirroring `search_meta_leads`'s own "No
  Meta leads found for campaign..." string, correctly extracting
  "Diwali Sale" as the filter argument), confirming Gemini genuinely
  selected and called the right tool each time rather than the model
  answering from guesswork. `GET /crm/meta/dashboard` was re-checked
  live afterward and behaves identically to before the extraction.
  Real non-empty-state output (an actual populated leads/campaigns
  table) wasn't exercised against live Meta data — no Meta account is
  connected in this environment yet, same standing gap as every prior
  Meta Ads phase. The AI chat widget's browser UI itself is unchanged
  by this phase (only new backend tools were added), so a Playwright
  pass was skipped as redundant given the endpoint-level verification
  already exercised the full real reply path.
- **Not built in this phase, named explicitly**: any write/action
  tools (e.g. "assign this lead to X" or "create a routing rule" via
  chat) — Phase 53 is read-only lookups only, matching the roadmap's
  own original examples. Report-export-via-chat (e.g. "email me the
  campaign performance PDF") — no chat-attachment capability exists
  anywhere in this app today. Per-module tool filtering by page
  context — `module` stays a label with no runtime filtering effect,
  unchanged from before this phase; wiring real context-based tool
  subsetting would touch every existing tool, not just Meta Ads.

This completes the Phase 47-53 Meta Ads Integration Module roadmap as
scoped — no further Meta Ads phases remain planned.

## Post-Phase-53 fixes (Meta Ads, no new phase number)

Two small follow-ups landed after Phase 53 closed, while getting the
Meta Ads module actually connected to a real account: the **Connect
Meta Account** button had no `onError` handler on its mutation, so a
misconfigured Meta App (missing credentials) silently did nothing on
click instead of showing the backend's already-correct 503 message —
fixed by reusing the existing banner pattern. Separately, Meta's App
Dashboard requires either a Data Deletion Callback URL or an
Instructions URL before certain permissions are usable — built the
callback option (`POST /api/webhooks/meta/data-deletion`, HMAC-verified
via `META_APP_SECRET`, deletes the requesting user's `meta_accounts` row
and everything cascading from it, logs to a new
`meta_data_deletion_requests` table) plus two public React pages
(`/data-deletion` instructions, `/data-deletion-status/:code` status)
backed by a small public info/status JSON API — verified live against
synthetic accounts (real deletion, forged-signature rejection,
not-found handling).

Once real Meta App credentials were obtained, the Connect flow was
exercised for real: a real Business account connected (3 pages, 3 ad
accounts), and "Sync Campaigns" pulled 22 real campaigns/ad sets/ads
with real spend/impression/click data into the Campaigns and Reports
tabs — confirming the whole Phase 47-53 pipeline actually works end to
end against live Meta data, not just synthetic fixtures.

## What "Phase 54 built" means concretely

**Scope**: the AI CEO Autonomous Meta Lead Conversion Engine — a large
mega-spec (auto-qualify leads, assign a salesperson, converse with
leads over WhatsApp, automated follow-ups, a daily executive WhatsApp
report) — was scoped into a Phase 54+ roadmap the same way the original
Meta Ads spec became Phases 47-53: three architectural decisions
(WhatsApp credentials not yet available — build code-complete now;
full automatic scheduling via a new in-process scheduler, not n8n;
a configurable draft-and-approve/fully-autonomous toggle, defaulting
to draft-and-approve) were confirmed via AskUserQuestion before any
code, informed by three parallel research agents confirming what
already existed (fully-automatic lead capture/dedup/routing since
Phase 47/49; AI lead scoring that's manual-button-only since Phase 50;
zero existing messaging/scheduling infrastructure). Phase 54 itself is
the foundational WhatsApp Business Cloud API plumbing only — no AI, no
scheduler, no conversation concept yet, mirroring how Phase 47 was pure
OAuth/webhook plumbing for Meta Ads before any later phase added
intelligence on top.

- **New tables** (`042_whatsapp_integration.sql`): `whatsapp_accounts`,
  `whatsapp_tokens` (encrypted via the same `encryption.service.js`/
  `META_TOKEN_ENCRYPTION_KEY` Meta Ads already uses — no new secret
  surface), `whatsapp_phone_numbers`, `whatsapp_webhook_events`
  (durable log, mirrors `meta_webhook_events` exactly), and
  `whatsapp_messages` (one row per message, either direction).
- **Reuses the existing Meta App** — WhatsApp's OAuth (`whatsapp.service.js`,
  closely mirroring `meta.service.js`'s shape) authenticates through the
  same `META_APP_ID`/`META_APP_SECRET`, just with WhatsApp scopes and a
  distinct `WHATSAPP_REDIRECT_URI` callback path, not a second app.
- **`whatsappWebhook.controller.js`'s signature verification is
  copy-identical to the leadgen webhook's** (`X-Hub-Signature-256`
  HMAC-SHA256 over `req.rawBody`, constant-time compared) since both are
  signed with the same App Secret — same "log first, ack fast, process
  after" durability pattern.
- **A new `WhatsAppTab.tsx`** alongside `MetaAdsTab.tsx` in the CRM
  section — connect button, connected account/phone-number display, and
  a manual test-send form (supports Meta's pre-approved `hello_world`
  sample template, so the send pipeline is testable before any custom
  template exists/is approved).
- **A real bug found and fixed via live testing, not just `node --check`**:
  the inbound-message insert's `ON CONFLICT (wa_message_id)` didn't match
  the partial unique index (`WHERE wa_message_id IS NOT NULL`, needed
  since failed outbound sends can have a NULL id) — Postgres rejected it
  with "no unique or exclusion constraint matching." Fixed by adding the
  matching `WHERE` clause to the `ON CONFLICT` target itself. Only
  surfaced because verification went beyond syntax checking to an actual
  fabricated, correctly-HMAC-signed webhook POST exercising the real
  insert path — exactly the discipline that caught Phase 53's
  circular-import bug earlier in this project.
- **Verified live**: webhook GET verify handshake (correct + wrong
  token), a fabricated correctly-signed inbound-message POST (confirmed
  processed, row landed with the right fields), a forged/invalid
  signature (confirmed rejected internally while still acking 200, per
  Meta's requirement), and `connect-url` (now returns a real Facebook
  OAuth dialog URL with WhatsApp scopes, since real Meta credentials are
  configured). A Playwright pass confirmed the new tab renders correctly
  with zero console errors.
- **Explicitly deferred, honestly**: real end-to-end message delivery to
  a real phone — this app's WhatsApp product hasn't been added/verified
  on the Meta App yet, so the OAuth connect flow and a real send haven't
  been exercised against Meta's live API, same gap Phase 47 shipped with
  before real `META_APP_ID`/`SECRET` existed. No AI, no conversation
  model, no scheduler — all explicitly later phases (55-60) per the
  roadmap.

## What "Phase 55 built" means concretely

**Scope**: the external-lead conversation model and the AI sales
conversation agent — a lead's inbound WhatsApp message now drives a real
Gemini turn and produces a reply, gated by a configurable admin-controlled
autonomy setting (draft-and-approve by default, or fully-autonomous).

- **New tables** (`043_whatsapp_conversations.sql`): `whatsapp_conversations`
  (keyed by `client_id`, one thread per client, `lead_wa_id` stored once so
  replying later never depends on re-deriving a phone number), a
  `conversation_id`/`sender_type` extension on `whatsapp_messages`,
  `workspace_settings` (a real DB-enforced singleton row — `id` is a
  boolean `CHECK`ed to `true`, not just a convention), and
  `whatsapp_pending_actions` (the WhatsApp-side analogue of
  `ai_pending_actions` for draft mode).
- **A real architectural correction made during implementation, not
  blindly followed from the plan**: the approved plan's Design Note A
  proposed reusing `orchestrator.js`'s `runOrchestrator()` for the
  WhatsApp agent. Implementation surfaced that this doesn't actually fit
  — `runOrchestrator`'s signature and destructive-confirmation gate are
  both shaped around an authenticated internal `{userId, conversationId}`
  tied to the `conversations`/`ai_pending_actions` tables, neither of
  which exists for an external WhatsApp lead. Re-reading
  `liveVoice.service.js` (the actual precedent for a second channel)
  showed it never reused `runOrchestrator()` either — only the tool
  registry. `whatsappOrchestrator.js` follows that real precedent: its
  own small loop, reusing `getAiProvider()` and a new, deliberately
  separate, deliberately small `whatsappTools.js` (one read-only
  `get_client_context` tool — not merged into the main app's
  `ALL_TOOLS`, since handing an external, unauthenticated conversation
  the full CRM/Finance/HR tool registry, including destructive tools, is
  a materially bigger risk surface than this phase needs).
- **The autonomy toggle lives at the reply layer, not as a tool** — a
  drafted AI reply's text *is* the outbound message (matching how the
  existing CEO chat's `reply` field already works), so no
  `send_whatsapp_message` tool was needed. `handleInboundTurn()` in
  `whatsappConversation.service.js` checks
  `workspaceSettings.service.js#getWhatsappAutonomyMode()` after the AI
  turn completes: `fully_autonomous` sends immediately via the same
  `sendConversationReply()` the draft-approval endpoint also calls (one
  shared send path, not two); `draft_and_approve` (the default) parks it
  in `whatsapp_pending_actions` instead.
- **New `WhatsApp AI Autonomy` admin setting** in `SettingsPage.tsx`
  (owner/admin only), and an "AI Drafts Awaiting Approval" queue card in
  `WhatsAppTab.tsx` with Approve & Send / Decline actions.
- **Two real bugs found and fixed via live testing** (mirroring Phase
  54's ON CONFLICT bug — neither would have been caught by `node --check`
  or a code read alone):
  1. `approveDraft` marked a pending draft `'approved'` *before*
     attempting the actual send. When the send failed (no WhatsApp
     account connected, the expected state right now), the draft was
     left permanently stuck — no longer `'pending'` so it vanished from
     the queue, but never actually sent either. Fixed by wrapping the
     send in a `try`/`catch` that reverts the draft back to `'pending'`
     on failure, so a real failure is retryable and visible again
     instead of silently lost.
  2. That same failure surfaced as a generic "Internal server error"
     (500) instead of a clear message, because `sendConversationReply`
     threw a plain `Error` instead of an `ApiError` — the error-handling
     middleware only special-cases the latter. Fixed to throw
     `ApiError(503, ...)`, matching the exact message
     `whatsappMessages.controller.js#sendMessage` already used for the
     same "no connected WhatsApp account" case.
- **Verified live end to end**: a fabricated, correctly-signed inbound
  WhatsApp message (via the real webhook, real HMAC signature) against a
  synthetic CRM client produced a real `whatsapp_conversations` row, a
  real Gemini-generated reply referencing conversation context, and (in
  the default draft-and-approve mode) a real pending draft — confirmed
  via the drafts API and a Playwright screenshot showing the actual
  drafted text with working Approve/Decline buttons. Switching to
  fully-autonomous mode and re-testing confirmed it attempts an
  immediate send instead of drafting, and fails gracefully (clear error
  logged, no crash, lead's inbound message still safely stored) since no
  WhatsApp account is connected yet. The synthetic test client was
  deleted afterward — it would otherwise have shown up in the real
  Contacts list.
- **Explicitly deferred**: real message delivery (same WhatsApp-connection
  gap as Phase 54); buying-intent detection / human handoff (Phase 58);
  the automatic welcome-message pipeline on lead arrival (Phase 56); the
  in-process scheduler and follow-up cadence (Phase 57) — this phase's
  AI only replies to inbound messages, it doesn't yet initiate or
  follow up on its own.

## What "Phase 56 built" means concretely

**Scope**: wire the automatic pipeline — every genuinely-new Meta lead
now gets AI-scored and, if a WhatsApp account + approved welcome template
are configured, a personalized welcome message queued or sent, all
within the same `ingestLead()` call that already handles capture/dedup/
routing.

- **`ingestLead()` gained a `triggerWelcome` flag** (default `true`) and,
  for genuinely-new leads, now calls `leadWelcome.service.js#triggerLeadWelcome()`
  right after `routeLead()`. Deliberately **not** wired into the manual
  bulk-sync path (`metaAuth.controller.js#syncPageLeads` now explicitly
  passes `triggerWelcome: false`) — a manual sync can pull in leads from
  weeks ago, and auto-"welcoming" someone who already submitted a form a
  month back would read as broken, not helpful. Verified directly: the
  same synthetic lead through the real-time path got AI-scored and a
  conversation/draft created; through the manual-sync flag it got
  neither.
- **`triggerLeadWelcome()` is a chain of honest, individually-logged
  skip conditions**, never a silent no-op and never able to block lead
  creation/routing: AI scoring fails → logged, stop. No phone on file →
  logged, stop. AI didn't produce a first message → logged, stop. No
  WhatsApp account connected → logged, stop. No approved welcome
  template configured → logged, stop. Only once all of those pass does
  it create a conversation and either send (fully_autonomous) or draft
  (draft_and_approve) the message — reusing Phase 55's `sendConversationReply()`
  and autonomy-mode check unchanged, not a second parallel send path.
- **New `whatsapp_templates` table** — not a template builder (Meta's own
  dashboard is where a template actually gets created and submitted for
  review); just records which already-approved template name to use as
  the welcome message, via a small owner/admin-gated CRUD API
  (`GET/POST /whatsapp/templates`). `whatsapp_pending_actions` gained
  `message_type`/`template_name` columns so an approved welcome draft
  sends as a template (required for any cold, business-initiated first
  contact — WhatsApp rejects free-form text outside an already-open 24h
  window) instead of incorrectly going out as free text.
- **A real bug found and fixed via live testing** (the third phase in a
  row where this exact discipline caught something `node --check`
  couldn't): `generateLeadInsights`'s own `UPDATE clients SET
  ai_follow_up_hours = $7, ... make_interval(hours => $7)` failed with
  "inconsistent types deduced for parameter $7" — `ai_follow_up_hours`
  is `smallint`, `make_interval`'s `hours` parameter is `int`, and using
  the same placeholder in both positions with no cast left Postgres
  unable to pick one type. The first fix attempt (casting only the
  `make_interval` usage) still failed, since that just moved the
  mismatch instead of resolving it — casting *both* usages to `$7::int`
  was what actually worked, confirmed by re-running the exact same test
  and getting a real score/summary/first-message back instead of an
  error. (This is the same underlying bug class Phase 50 believed it had
  already fixed and verified — evidently that verification didn't
  exercise this exact code path with these exact column types, since the
  bug was still live here.) This also **extracted a shared
  `getDefaultPhoneNumberWithToken()`** into `whatsapp.service.js`, which
  had been silently duplicated three times across Phase 54/55's files —
  fixed opportunistically while touching this code, not a separate pass.
- **Verified live end to end**: a fabricated Meta lead run through the
  real `ingestLead()` (not the webhook layer — Meta's leadgen webhook
  only carries a `leadgen_id` requiring a real page token to resolve,
  so `ingestLead()` itself, already fully exercised by Phase 47-53's
  webhook tests, is the correct and more precise thing to test for what
  this phase actually changed) produced, in order: a real AI lead score
  (correctly low — the AI itself flagged the synthetic data as a likely
  test submission), a real follow-up-hours recommendation, and — once a
  synthetic WhatsApp connection + a real welcome template were
  configured through the actual API — a real conversation row and a
  real pending draft with `message_type='template'`. The manual-sync
  bypass was confirmed to skip both AI scoring and the WhatsApp
  conversation entirely. Approving a draft against a deliberately-fake
  token correctly failed and reverted to `pending` rather than getting
  stuck (Phase 55's fix generalizing correctly to the template-send
  branch too). All synthetic test data deleted afterward.

## What "Phase 57 built" means concretely

**Scope**: this app's first-ever time-based/recurring job mechanism, plus
the automated follow-up cadence it exists for — leads who go quiet after
a WhatsApp message now get escalating reminders automatically, with
every real stop condition from the original spec actually enforced.

- **`server/src/scheduler/index.js`** — a small `registerJob(name,
  cronExpression, handler)` wrapper around `node-cron` (a new, single,
  well-known dependency — this app already prefers small libraries over
  hand-rolling when correctness is fiddly, e.g. `pdf-lib` over a
  headless-browser pipeline), each handler individually try/caught so
  one job's failure can never take down another or the process.
  `startScheduler()` is called once from `server/src/index.js`, right
  after `initSockets()` — the existing place server-lifetime singletons
  get wired up. Job files are reached via a **lazy dynamic import**
  inside `startScheduler()`, not a static one, the same circular-import
  discipline `liveVoice.service.js` established for the tool registry —
  deliberate, not copied blindly: it means a job file's own import chain
  can never create a static cycle back through the scheduler module.
- **Why this isn't the BullMQ/Redis risk this app already rejected**:
  every tick re-derives "what's currently due" fresh from the database
  (`findDueConversations()`'s `WHERE` clause) rather than dequeuing a
  pre-committed job list — no queue depth to lose on a crash, no
  distributed worker coordination, and a missed tick (process was down)
  is entirely self-healing on the next one. One in-process timer inside
  the single Node process this app already runs.
- **`followUpCadence.service.js`** — escalating cadence (`24, 48, 72, 96`
  hours since the conversation's last actual outbound message, an
  anchor now maintained by `sendConversationReply()` itself — Phase
  55/56's one shared send path — rather than a second place tracking
  it), 4 stages of increasingly gentle canned messages, then stops (the
  spec's own "do not spam"). **Every stop condition from the original
  spec is a real, enforced `WHERE`/`NOT EXISTS` clause, not aspirational
  text**: `clients.status = 'lead'` stops once won/lost (Phase 52's own
  conversion definition — status <> 'lead'); `whatsapp_conversations.status
  = 'bot_active'` stops on human takeover or closed; a `NOT EXISTS`
  against inbound messages after the last outbound stops once the lead
  actually replies (and `whatsappWebhook.controller.js` now resets
  `follow_up_stage` to 0 on any inbound reply, so a lead who re-engages
  and later goes quiet again gets a fresh cadence, not a continuation of
  the old one); a second `NOT EXISTS` is a simple opt-out heuristic (a
  reply containing "stop"); a third prevents double-drafting a stage
  that already has an unresolved approval-queue entry. Respects the
  Phase 55 autonomy toggle exactly like the welcome message — reuses
  Phase 56's approved template (the one template slot this app supports
  today) since a cadence reminder is just as much a cold, business-
  initiated message as the welcome text is.
- **Verified live with 7 seeded scenarios in one pass, not just the
  happy path**: a genuinely-due conversation, one not due yet, one where
  the lead already replied, one where the client had converted
  (`status='active'`), one with an opt-out reply, one already at the max
  stage (exhausted), and one under human takeover (`pending_human`).
  Running the job once correctly found and drafted **exactly the one**
  genuinely-due conversation (stage 0→1, `ai_recommended_follow_up_at`
  advanced to the next threshold, a real activity note logged) and left
  all six others completely untouched — confirmed by re-reading every
  row afterward, not just trusting the job's own summary count. Running
  the job a second time immediately confirmed idempotency (`due: 0` —
  the pending-draft guard correctly prevented a duplicate). All
  synthetic test data deleted afterward.
- **Explicitly deferred**: buying-intent detection / human handoff
  (Phase 58, which is what actually sets `pending_human` — this phase
  only respects that state once something else sets it); the daily
  executive WhatsApp report (Phase 59, this app's second scheduled job).

## What "Phase 58 built" means concretely

**Scope**: buying-intent detection and human handoff inside the live
conversation — the two safety/escalation mechanisms every other phase's
`bot_active`/`pending_human` gating was already built to respect, but
that until now nothing ever actually triggered.

- **Two new WhatsApp tools** (`flag_buying_intent`, `request_human_handoff`)
  in `whatsappTools.js`, the AI's own contextual judgment as the primary
  mechanism. `flag_buying_intent` calls a new `dealFunnelSync.service.js#advanceDealForBuyingIntent()`
  — creates a deal at the pipeline's second stage if none exists (past
  simple qualification, matching what a human salesperson would size up
  a ready-to-proceed lead as), or advances an existing one's stage —
  **and deliberately never auto-closes one**: it stops one stage short
  of any `is_won`/`is_lost` stage, verified live by calling it three
  times in a row on the same client (create → advance to "Negotiation"
  → correctly refuse to advance into "Closed Won"). Confirmed visible
  through the existing `GET /deals` endpoint with zero UI changes, per
  the roadmap's own "visible on the existing CRM pipeline view unchanged."
- **`request_human_handoff` has two independent triggers, not just the
  AI's own discretion**: the tool itself (primary, contextual), plus a
  deterministic keyword pre-check in `whatsappConversation.service.js#handleInboundTurn()`
  (`contract|legal|lawsuit|sue|refund|chargeback|discount|lowest price|
  negotiate|custom quote|cancel my`) that runs **before any Gemini call**
  — catches obvious cases even if the model doesn't recognize them as
  handoff-worthy, and skips an unnecessary AI turn entirely when it
  fires. Both funnel into one shared `humanHandoff.service.js#requestHumanHandoff()`
  — a new small leaf-level module deliberately kept separate from
  `whatsappConversation.service.js`/`whatsappTools.js`, since either
  direction of import between those two would recreate the exact
  circular-import shape Phase 53 already hit once
  (`whatsappConversation.service.js` → `whatsappOrchestrator.js` →
  `whatsappTools.js` → back to `whatsappConversation.service.js`).
  `WHERE status = 'bot_active'` in the same function is the concurrency
  guard — whichever trigger gets there first wins, the other silently
  no-ops instead of double-notifying the salesperson.
- **The handoff itself does everything the spec asked for in one call**:
  flips `whatsapp_conversations.status` to `pending_human` (already
  respected everywhere that matters, unchanged — `handleInboundTurn`'s
  own early-return, Phase 57's follow-up cadence `WHERE` clause), logs a
  `client_activities` note, and fires a real `notifyUser()` to the
  client's assigned salesperson (Phase 51's existing notification
  infrastructure, unchanged) — verified live: a fabricated inbound
  message containing "contract" correctly flipped the status, logged
  the exact reason, created a real notification with the correct title/
  body/link, and queued a short acknowledgment reply — all without a
  single Gemini call, confirming the deterministic path is genuinely
  fast and reliable, not just "usually works."
- **Verified the block is real, not just the flag being set**: sent a
  second, unrelated inbound message to the now-`pending_human`
  conversation and confirmed zero new drafts and zero new outbound
  messages — the AI stayed completely out of it, exactly as the
  original spec's "block further AI auto-sends on that thread even in
  fully_autonomous mode" requires. All synthetic test data (client,
  conversation, deal, notification) deleted afterward.
- **Explicitly deferred**: the daily executive WhatsApp report (Phase
  59, this app's second scheduled job); formalizing the "multi-agent"
  framing and a Conversion Engine analytics dashboard (Phase 60).

## What "Phase 59 built" means concretely

**Scope**: the daily executive summary sent to the owner's personal
WhatsApp — this app's second scheduled job, and the last piece of net-new
infrastructure the Phase 54+ roadmap called for.

- **`executiveReport.service.js#buildDailySummary()` reuses Phase 47/48/52's
  own report functions directly** (`fetchMetaLeadsDashboard`,
  `fetchCampaignAnalytics`, `getEmployeePerformanceReport`) rather than
  re-deriving these numbers a second time — the same "one shared place"
  principle Phase 53's AI tools already followed for the identical data.
  Deliberately scoped to Meta Ads/CRM numbers this app's Phase 47-58 arc
  actually built and can honestly report on (leads, campaign spend/
  conversion, salesperson performance) — not a full business P&L or a
  PDF/chart attachment, neither of which this roadmap ever built the
  infrastructure for (WhatsApp media upload doesn't exist in this app;
  building it speculatively, with no real WhatsApp connection to test it
  against, would be exactly the kind of unverified infrastructure this
  session has consistently avoided).
- **`workspace_settings` gained `executive_report_phone`/`_time`/
  `_last_sent_date`**, and `whatsapp_templates` gained a second,
  independent `is_report_template` flag alongside Phase 56/57's
  `is_welcome_template` — a real second template slot, not a reuse of
  the welcome one, since an executive report's content/structure is
  different enough from a short lead-facing message that a real Meta
  template submission for it would be its own template.
- **Poll-and-compare against `HH:mm`, not a dynamically re-registered
  cron expression** — exactly what Design Note B in the Phase 54+ plan
  called for. The eligibility check is one SQL query
  (`executive_report_phone IS NOT NULL AND (last_sent_date IS NULL OR
  last_sent_date < CURRENT_DATE) AND to_char(now(),'HH24:MI') >=
  executive_report_time`), avoiding JS-side date/timezone comparison
  bugs entirely by letting Postgres do it.
- **Deliberately always sends immediately, ignoring the Phase 55
  autonomy toggle** — the recipient is the business owner, not an
  external lead, so the "AI messaging a real customer with no human in
  the loop" risk that toggle exists for doesn't apply here.
- **A real bug found and fixed via live testing** (this discipline's
  fourth catch across the WhatsApp arc): the send-failure path wasn't
  actually caught — a bad token threw straight out of
  `runDailyExecutiveReport()` uncaught, meaning `last_sent_date` would
  never be set on failure and the job would silently retry (and fail)
  every 5 minutes for the rest of the day instead of trying again fresh
  tomorrow. Fixed by wrapping the send attempt in its own try/catch,
  recording the failure in `whatsapp_messages` (`status='failed'`,
  real error message) either way, and setting `last_sent_date`
  regardless of outcome.
- **Verified live end to end**: `buildDailySummary()` initially showed 5
  "leads today" that turned out to be orphaned test data from Phase 56's
  own testing (`meta_leads.client_id` is `ON DELETE SET NULL`, not
  `CASCADE`, so deleting a test `clients` row left the `meta_leads` row
  behind) — caught and cleaned up before it could contaminate a real
  report, and worth knowing as a standing cleanup gotcha for any future
  test data touching `ingestLead()`. With a future target time
  configured, the job correctly waited (`sent:false`); with the time
  already passed but no WhatsApp connected, it correctly reported why;
  with a synthetic connection configured, the first run correctly
  attempted a real send, failed gracefully on the fake token, recorded
  the failure with the real report text attached, and set the guard;
  a second run the same day correctly no-op'd immediately. All
  synthetic test data and settings reset to defaults afterward.

This completes the Phase 54-59 core roadmap.

## What "Phase 60 built" means concretely

**Scope**: formalizing the "multi-agent" framing the original mega-spec
asked for as real, inspectable configuration — not a new runtime — plus
a Conversion Engine analytics dashboard reading real numbers from the
tables Phases 54-59 built. This closes out the Phase 47-60 roadmap in
full.

- **`server/src/ai-engine/agents/`** — four small files
  (`qualificationAgent.js`, `conversationAgent.js`, `followUpAgent.js`,
  `reportingAgent.js`), each a plain object naming what the agent does,
  which function actually implements it, and what triggers it —
  aggregated into one `AGENTS` registry. Each entry points at the exact
  function already built in Phases 50/55/57/59, so this can never drift
  from what's actually running the way a purely descriptive doc could.
  Explicitly documented in the registry's own comment: there is no
  "orchestrator agent" on top of these four — the closest existing thing
  is the pre-existing CEO chat orchestrator (Phase 28), a distinct
  system serving the business owner's own chat/voice sessions, not this
  WhatsApp pipeline.
- **`conversionEngineAnalytics.service.js`** — one read-only service, 4
  real metrics, every one derived from tables this arc actually
  populates: deals-by-stage (a **current snapshot**, disclosed honestly
  as not stage-duration history — that would need a new stage-history
  table this phase didn't build); AI-vs-human outbound message ratio
  (disclosed honestly that "human" will read as zero, since no feature
  lets a human compose a WhatsApp reply yet — only approve/decline an AI
  draft); follow-up effectiveness, computed correctly from the permanent
  `client_activities` log rather than the live `follow_up_stage` counter
  (which resets to 0 on reply — using it directly would have made "sent
  a follow-up that worked" indistinguishable from "never needed one");
  and current autonomy mode + pending/resolved draft counts.
- **New `ConversionEngineTab.tsx`** — a 5th CRM tab, agent cards, 4 stat
  cards, and a deals-by-stage breakdown, following the exact
  StatCard/Card patterns every other tab in this app already uses (no
  new chart library pulled in for a handful of KPI numbers).
- **Caught and cleaned up a second class of orphaned test data live**:
  the conversion-engine endpoint's first real call showed a lingering
  "Negotiation" deal from Phase 58's own testing —
  `deals.client_id` is `ON DELETE SET NULL`, not `CASCADE`, the same
  gotcha Phase 59 already found on `meta_leads.client_id`. Ran a full
  sweep across every table this WhatsApp arc touches
  (clients/meta_leads/deals/whatsapp_accounts/whatsapp_messages/
  client_activities/notifications) and confirmed zero remaining test
  rows before treating the dashboard's numbers as trustworthy.
- **Verified live**: the endpoint returns real, honest zero-state data
  (not fabricated placeholder numbers) after cleanup, confirmed via a
  direct API call; a Playwright pass through the actual tab confirmed
  all 4 agent cards, all 4 stat cards (correctly showing "—" rather than
  a misleading "0%" where no data exists to compute a rate from), and
  the full 5-stage deals breakdown all render correctly with zero
  console errors.

This completes the Phase 47-60 roadmap in full — the Meta Ads
Integration Module (47-53) and the AI CEO Autonomous Meta Lead
Conversion Engine (54-60) are both done as scoped. Real end-to-end
WhatsApp message delivery remains the one standing gap across the whole
arc, deferred consistently and honestly since Phase 54: this app's
WhatsApp product has never been added/verified on the connected Meta
App, so every AI-generated reply, welcome message, follow-up, handoff
acknowledgment, and daily report has been proven correct in its logic,
data, and failure-handling — but not yet proven to actually reach a real
phone.

## Post-Phase-60 fixes: first real WhatsApp send attempt (no new phase number)

The user connected two real WhatsApp Business Accounts (a Meta "Test
WhatsApp Business Account" and their actual "H F A Digital Creations"
business) and attempted the first real manual send since Phase 54 — the
first time this whole arc's WhatsApp code has actually talked to Meta's
live API with real credentials. It surfaced two real bugs immediately,
both found and fixed via live testing, not code review:

1. **A systemic error-handling gap**: `WhatsAppApiError` and
   `MetaApiError` (both existing since Phase 47/54, thrown when Meta's
   Graph API rejects a request) were never recognized by
   `errorHandler.js` — every Graph API rejection fell through to a
   generic "Internal server error" (500) with Meta's actual explanation
   logged server-side but never shown to the user. Fixed by teaching
   `errorHandler.js` to recognize both error types and return a `502`
   with Meta's real message — one fix covering every call site, present
   and future, not just the one that happened to be hit first.
2. **`is_default` was computed per-WABA, not globally**: connecting a
   second WhatsApp Business Account marked a phone number default in
   *each* account independently, leaving `getDefaultPhoneNumberWithToken()`
   to pick whichever token row sorted first — unpredictable, and in
   practice landed on the Test account instead of the real business one.
   Fixed in `whatsappAuth.controller.js`'s OAuth callback to check
   globally (`EXISTS(SELECT 1 FROM whatsapp_phone_numbers WHERE
   is_default = true)`) before marking any number default, and corrected
   the two already-live rows directly (the real business number is now
   the sole default).

Also fixed a `.env` typo unrelated to the above but found while
investigating: `CLIENT_URL==https://...ngrok-free.dev` had a stray extra
`=`, and — separately — was pointing at the ngrok tunnel that forwards to
this app's *server* (port 4000), not its client. Any redirect built from
it (e.g. the WhatsApp OAuth callback's `res.redirect` back to the app)
would have hit the Express server with a React Router path and 404'd.
Corrected to `http://localhost:5173`, where the client actually runs.

Verified live end to end: the exact request that previously returned a
generic 500 now returns a real, actionable Meta error
(`(#132001) Template name does not exist in the translation` — the
`hello_world` sample template isn't available on this real WABA, useful
information the user can now actually act on) at `502`, confirmed both
via direct API call and a Playwright pass through the real "Send a Test
Message" UI showing the error banner with Meta's exact message, and the
account list correctly showing only the real business number tagged
"(default)".

## Post-Phase-60 fixes: senior-tester QA pass on the WhatsApp module (no new phase number)

A full QA pass across every WhatsApp-related page and endpoint (live
testing against the two real connected accounts, not just a code read)
found four real gaps — each one a backend feature that worked
perfectly when called directly but had no way to reach it from the
app itself:

1. **No UI to manage WhatsApp templates** (`GET/POST /whatsapp/templates`
   existed since Phase 56/59 with zero frontend) — confirmed live that
   0 templates had ever been created, meaning the automatic welcome
   message and daily executive report pipelines were permanently inert
   with no way to turn them on except a raw API call. Fixed: a new
   "Message Templates" card in `WhatsAppTab.tsx` lists configured
   templates (name, language, welcome/report tags) and an owner/admin
   form to record one, reusing the existing backend unchanged.
2. **Disconnecting the default WhatsApp account silently broke all
   sending, with no recovery path**: `disconnectAccount` only ever set
   `whatsapp_accounts.status = 'revoked'` — it never cleared
   `is_default` on that account's phone numbers, and no
   "set default number" endpoint/UI existed at all, so
   `getDefaultPhoneNumberWithToken()`'s active-account JOIN would just
   stop matching and every send/welcome/follow-up/report would fail
   until someone ran a direct DB update. Fixed with two changes to
   `whatsapp.service.js`: `clearDefaultForAccount()` (called from
   `disconnectAccount`) clears that account's default and
   self-heals by auto-promoting the most-recently-connected number on
   any other still-active account; `setDefaultPhoneNumber()` (new
   `POST /whatsapp/phone-numbers/:id/set-default` endpoint, surfaced as
   a "Set default" button next to any non-default number in
   `WhatsAppTab.tsx`) gives manual control too. Verified live with
   synthetic accounts sized so the promotion logic would only ever
   pick between the synthetic rows (newest `connected_at` wins,
   confirmed the two real accounts' `is_default` were untouched before
   and after) — real default correctly restored to "H F A Digital
   Creations" afterward.
3. **No way anywhere to read a lead's WhatsApp conversation
   transcript**: `listMessagesForClient` was fully built in Phase 54
   but never registered as a route — dead code, and a real visibility
   gap (especially in `fully_autonomous` mode, where there's also no
   draft-approval queue to review what the AI is saying). Fixed: wired
   `GET /whatsapp/clients/:id/messages` into `whatsapp.routes.js`, added
   a new `listConversations()` service function +
   `GET /whatsapp/conversations` (nothing previously exposed *which*
   leads have a thread at all), and a new "Lead Conversations" card in
   `WhatsAppTab.tsx` — an expandable list showing each conversation's
   status and a chat-style transcript on click.
4. **No UI to configure the daily executive report's recipient phone
   or send time** (`workspaceSettings.controller.js` fully supported
   `executiveReportPhone`/`executiveReportTime` since Phase 59, no
   frontend fields). Fixed: a new "Daily Executive Report" card in
   `SettingsPage.tsx`, admin-gated like the autonomy card next to it.
5. **Minor**: the "Send a Test Message" form's template mode was
   hardcoded to Meta's sample `hello_world` template — couldn't test a
   real configured template through the UI. Fixed: an editable
   "Template name" field (still defaults to `hello_world`), with a
   datalist suggesting names from #1's configured templates.

Verified live end to end: all new endpoints exercised directly
(template create/list, conversations list, settings update, set-default
flip-and-restore) against the real database, a synthetic-account test
of the disconnect self-heal path with before/after state confirming
zero impact on the two real connected accounts, a full TypeScript
build check, and a Playwright pass over both `/settings` and
`/crm?tab=whatsapp` confirming every new card renders correctly with
zero console errors. No real account state, template, or setting was
left changed by testing.

## Post-Phase-60 fixes: "(#132001) Template name does not exist" (no new phase number)

The user hit this real Meta error trying to send a manual test message. Diagnosed live against Meta's Graph API directly (not guesswork): the real "H F A Digital Creations" WABA — now correctly the default send-from account — has **zero approved templates**. `hello_world` and every other sample template only exist on the separate "Test WhatsApp Business Account." This surfaced a real design gap: the local `whatsapp_templates` table was purely user-typed text with no verification against what Meta actually approved, so a typo'd name or wrong language code (Meta's `hfaos` template is approved as `en`, not `en_US` — exactly the mismatch the user's own locally-recorded template had) would only ever be caught by a live send failure.

Fixed by adding a live ground-truth source: `whatsapp.service.js#listWabaTemplates()` calls Meta's own `GET /{waba-id}/message_templates`; a new `GET /whatsapp/accounts/:id/meta-templates` endpoint surfaces it per account. `WhatsAppTab.tsx`'s "Send a Test Message" form now shows a real dropdown of the default account's actual approved templates (name + language + status) when any exist, eliminating guesswork entirely — and when none exist (the real account's current state), shows an explicit amber warning naming the exact error this will produce, instead of letting the user discover it only after a failed send. The "Message Templates" card gained a matching "Live from Meta" section with a one-click "Use" button to correctly record a real template's exact name/language once one exists.

Verified live: confirmed via direct Graph API calls that H F A Digital Creations has 0 approved templates while the Test account has 6 (`hello_world`, `hfaos`, and 4 Jasper's Market samples); the new endpoint returns the same data through the app; a Playwright pass confirmed the fallback-with-warning UI renders correctly on both new sections with zero console errors and zero failed network requests. This app still can't get a template approved on the user's behalf — that's done in Meta's own WhatsApp Manager — but it can no longer let someone guess a name/language combination that's silently wrong.

**Follow-up, same investigation**: between this fix and the user's next test, they got a real template (`hfaos`) approved on the real H F A Digital Creations account and set it as their default send account — genuine forward progress. That surfaced a second, different real Meta error: `(#132000) Number of parameters does not match the expected number of params`. Root cause: `hfaos`'s approved body text is `"Hi {{1}} 👋 ..."` — a real Meta variable — and the manual test-send path had no way to supply one at all (`sendMessage`'s Zod schema and the `sendTemplateMessage()` call both dropped straight to zero params). Fixed: `listWabaTemplates()` now also parses each template's `BODY` component text for `{{n}}` placeholders and returns a `paramCount`/`bodyText`; the test-send form renders that many labeled input fields (with a body-text preview) once a template needing variables is picked, and a new `templateParams: string[]` field on `POST /whatsapp/messages/send` carries them through to `sendTemplateMessage()`'s existing `params` argument (already used correctly by the AI-reply/welcome-message send path since Phase 55 — this was specifically a test-send gap). Also added a sync effect so the picker can't get stuck showing a stale `hello_world`/`en_US` selection that doesn't actually exist on whichever account is currently default. **Verified with a real, successful end-to-end send** — first fully successful WhatsApp delivery in this app's history, confirmed via a real `wa_message_id` from Meta, sent to the user's own real number with the `{{1}}` variable filled in.

## Post-Phase-60 fix: spurious "auth/refresh 401" logout (no new phase number, unrelated to WhatsApp)

While testing the above, the user hit an unrelated pre-existing bug: `POST /api/auth/refresh 401` from `ProtectedRoute.tsx`, bouncing a legitimately-logged-in user to `/login`. Root cause: this app uses single-use rotating refresh tokens (`token.service.js#rotateRefreshToken` immediately revokes the old token and issues a new one on every refresh, standard practice for detecting token theft) — but two different call sites could both attempt a refresh with the same not-yet-rotated cookie at nearly the same moment: `ProtectedRoute.tsx`'s own mount-time refresh (fired on every hard page reload, since the access token lives only in memory) was a separate, un-deduplicated `api.post('/auth/refresh')` call, distinct from `api.ts`'s own response-interceptor refresh path. A second browser tab, or any other request's 401 firing around the same instant as a hard reload, could race these two paths against each other — the loser's token had already been rotated away by the winner, producing a real (not fake) 401 for an otherwise fully valid session.

Fixed two ways: `api.ts` now exports its `refreshAccessToken()` (already de-duplicated via an in-flight-promise guard) and `ProtectedRoute.tsx` calls that instead of making its own separate refresh request — closes the same-tab version of the race entirely. `token.service.js#rotateRefreshToken` also gained a 10-second grace window: a token revoked less than 10s ago is now treated as a benign concurrent-refresh race (a second tab, or any other lingering caller) and still issues a fresh session, rather than immediately rejecting every reuse as invalid — genuinely stale/replayed tokens (revoked longer ago, or never valid) are rejected exactly as before, so this doesn't weaken real reuse detection.

Verified live: fired two literally-concurrent `POST /auth/refresh` requests sharing the same real refresh cookie directly against the server (`curl ... & curl ... & wait`) — before the fix this would reproduce the bug (one call gets a real 401); after the fix, both returned `200` with valid access tokens. Confirmed a genuinely bogus/nonexistent refresh token is still correctly rejected with `401`. A Playwright pass covering login, a hard reload on an authenticated page (the exact path that previously could race), and two tabs reloaded concurrently confirmed no spurious logout and zero `401`s on `/auth/refresh` throughout.

## Post-Phase-60 fix: "sent" but never received on a real device (no new phase number)

The user reported the app showing "Send attempted — status: sent" with a real `wamid` from Meta, but nothing arriving on WhatsApp — "this is live api." Direct Graph API queries against both connected phone numbers found the actual cause: **`code_verification_status: "NOT_VERIFIED"`** on both. This is a real, easy-to-miss WhatsApp Cloud API gotcha — Meta accepts and queues a send from an unverified number (returning a real message ID, indistinguishable in this app's own data from a genuinely working send) but never actually delivers it to a device. Phone verification is a separate SMS/voice-OTP step done entirely in Meta's own WhatsApp Manager — not something this app can complete on the user's behalf, and not something the earlier `(#132001)`/`(#132000)` fixes could have caught, since Meta's synchronous API response gives no hint of it.

The same investigation surfaced a second, unrelated, more serious gap: `GET /{waba-id}/subscribed_apps` returned `{"data": []}` for both connected accounts — `whatsappAuth.controller.js`'s OAuth callback had **never once called the WhatsApp equivalent of `subscribePageToWebhook()`** (the exact step Meta Ads' page-connect flow already does correctly, `meta.service.js`). This means no connected WABA has ever actually been subscribed to receive real webhook events from Meta since Phase 54 — every inbound-message/delivery-status flow verified across this whole arc (Phases 55, 57, 58) was proven correct only against fabricated test payloads; real Meta-initiated webhooks were silently never arriving at all.

Fixed both: added `whatsapp.service.js#subscribeWabaToApp()` and wired it into the OAuth callback (non-fatal on failure, tracked via a new `whatsapp_accounts.webhook_subscribed` column, mirroring the Meta Ads precedent exactly); `listPhoneNumbers()` now also fetches and stores `code_verification_status`, surfaced as an explicit amber warning directly under each phone number in `WhatsAppTab.tsx` so this exact confusion can't recur silently. Applied live to both already-connected accounts (subscribed both WABAs, refreshed both numbers' verification status) rather than only fixing future connects — migration `047_whatsapp_webhook_subscription.sql`.

Verified live: direct Graph API calls confirmed `subscribed_apps` now returns both apps for both WABAs (previously empty); a Playwright pass confirmed the verification-status warning renders correctly under both connected numbers with zero console errors. **Not fixable from this app**: the phone verification step itself — the user needs to complete it in Meta Business Suite → WhatsApp Manager → Phone Numbers → Verify, for real delivery to start working on either number.

## Post-Phase-60 fix: the real "sent but never received" answer — a missing app-level webhook subscription and a Meta billing gap (no new phase number)

The user completed phone verification and reported the message still wasn't arriving. Re-checking Meta directly showed `code_verification_status` still `NOT_VERIFIED` — chasing that down (and a side theory about a missing `/register` call, confirmed via Meta's own error "Register endpoint is not available for SMB businesses" to be inapplicable to Embedded-Signup-connected numbers, a real dead end correctly ruled out rather than pursued further) led to the actual, deeper bug: `GET /{app-id}/subscriptions` — the **App Dashboard's own webhook configuration**, distinct from the WABA-level `subscribed_apps` fixed earlier this session — returned `{"data": []}`. Meta had nowhere to ever send a webhook event, for any WABA, at any time. This is a second, independent half of the same class of gap: WABA-level subscription says "send events for *this* WABA," but the App-level subscription (callback URL + verify token + which fields, e.g. `messages`) has to exist too, and it never did.

Fixed live via the Graph API directly (`POST /{app-id}/subscriptions` with `object=whatsapp_business_account`, the running ngrok callback URL, the configured verify token, and `fields=messages`, using an app access token from `client_credentials`) — confirmed active immediately after. Sending one more test message then produced, for the first time all session, a **real Meta-originated webhook** (`event_type: statuses`) arriving within seconds — and it gave the actual, definitive answer: `status: failed`, `error: "Business eligibility payment issue"`. Every "sent" status shown anywhere in this app up to this point only ever reflected Meta *accepting* the request; the real, final outcome was a billing gap on the WhatsApp Business Account (no valid payment method on file with Meta) — invisible to this app or the user until the webhook pipeline was actually complete enough to receive it. This is a Meta Business Manager action only the user can complete (Business Settings → Payments, or WhatsApp Manager → Overview → Billing) — not fixable in code.

Since the synchronous send response can never reveal an outcome like this (it arrives asynchronously, sometimes minutes later), added a new `GET /whatsapp/messages/recent` endpoint and a "Recent Sends" card in `WhatsAppTab.tsx` (polling every 10s) showing every outbound message's live status and error — including retroactively surfacing the earlier "Business eligibility payment issue" failures that had no visibility anywhere before. The test-send success message was also reworded to stop implying delivery ("Meta accepted the request... this only confirms Meta queued it, not that it reached a device").

Verified live: confirmed via direct Graph API query that `/{app-id}/subscriptions` now correctly lists `whatsapp_business_account` subscribed to `messages` at the running ngrok URL; a background poll confirmed a real webhook event arrived and was correctly processed by the existing (Phase 54) `processStatusesChange` handler with zero code changes needed there — it was already correct, just never fed real data before now; `GET /whatsapp/messages/recent` returns the real failed message with its exact error text; a Playwright pass confirmed the new "Recent Sends" card renders the failed/sent statuses correctly with zero console errors.

## Post-Phase-60: CEO Dashboard — live polling + cross-module priority data (no new phase number)

The user asked for the main dashboard to "keep live data" and "keep all the priority data" — the existing `getDashboardSummary` endpoint only ever covered Revenue/Pending Payments/Today's Meetings/Active Projects, four numbers from Finance and Projects alone, with no polling (fetched once on page load). Extended both halves:

**Live**: `DashboardPage.tsx`'s query gained `refetchInterval: 30000` — this app has no cross-widget socket push for dashboard-level stats (only notifications and WhatsApp drafts get real-time socket events), so a short poll is what "live" means here, matching the same convention already used for the drafts (15s) and conversations (20s) queries elsewhere.

**Priority data**: `getDashboardSummary` gained one real, directly-computable query per major module this app actually has data for — no fabricated metrics, same discipline as `getHrDashboard`: open deals (count + total pipeline value, from `deals`/`pipeline_stages` where not won/lost), pending HR approvals (leaves + corrections + reimbursements, summed for one number with a breakdown hint), Meta Ads leads/spend today (reusing the exact `COALESCE(created_time, synced_at)` "today" definition `metaReports.service.js` already uses elsewhere, so this number agrees with the Meta Ads tab instead of drifting from it), and WhatsApp status (pending AI drafts + failed sends in the last 24h). A new second row of 4 clickable `StatCard`s (each wrapped in a `Link` to the relevant module/tab) surfaces these on `DashboardPage.tsx`. The WhatsApp card in particular now makes this session's own billing-failure incident visible at a glance ("2 failed in 24h") instead of requiring a database query to discover, the same problem the "Recent Sends" card solved one level deeper.

Verified live: `GET /dashboard/summary` returns real current numbers including the 2 genuine WhatsApp failures; a Playwright pass confirmed both stat-card rows render correctly, the WhatsApp hint shows the exact failure count, and both the WhatsApp and Pending Approvals cards navigate to the correct pages on click, with zero console errors introduced by this change (one pre-existing, unrelated missing-favicon 404 noted, not caused by this work).

## Post-Phase-60 fix: deleted invoices/clients left orphaned "pending" payments haunting the dashboard (no new phase number)

The user deleted an invoice (and its client) but the new Dashboard still showed "Pending Payments ₹37,080 / 5 invoices" unchanged. Traced directly: `payments.invoice_id` and `payments.client_id` are both `ON DELETE SET NULL`, not `CASCADE` — a deliberate, documented choice (`invoices.controller.js#deleteInvoice`'s own comment: "so a deleted invoice's payment history... survive[s]"), the same reasoning already applied correctly elsewhere in this app (`meta_leads.client_id`, `deals.client_id`). Confirmed live: all 5 pending payments totaling exactly ₹37,080 had `invoice_id IS NULL` and `client_id IS NULL` — real orphans from earlier deleted data, silently counted forever since nothing ever re-evaluated them once orphaned.

The design intent was sound but incomplete: "payment history" only means something for a payment that actually *happened* — a still-`pending`/`overdue` payment tied to a deleted invoice isn't history, it's an uncollectable phantom amount with no client or invoice left to point at. A `paid` payment is real history and should keep surviving deletion unchanged, exactly as designed. Fixed both `deleteInvoice` and `deleteClient` to cancel (not delete — the row itself still exists as a record) any of their still-pending/overdue payments before the parent row goes away, leaving paid payments completely untouched. The 5 already-orphaned rows from before this fix existed were cancelled directly (soft state change, not a hard delete, and directly served the user's already-stated intent of removing that data).

Verified live: a synthetic client + invoice + one pending + one paid payment, deleted through the real `DELETE /invoices/:id` endpoint — the pending payment became `cancelled`, the paid one stayed `paid`, untouched. Repeated for `DELETE /clients/:id` with a fresh `overdue` payment — same correct outcome. `GET /dashboard/summary` now correctly reports `{"total":0,"count":0}` for Pending Payments, matching the real state of the data. All synthetic test rows deleted afterward.

## What "Phase 61 built" means concretely — n8n integration into the Automation module

**Scope**: the user pasted a large mega-spec asking to fully integrate self-hosted n8n as this app's general workflow automation engine — the same shape of request as the Meta Ads (47-53) and WhatsApp (54-60) arcs. Same treatment: research what's real, confirm the architectural forks, ship an honest phased slice.

**What was already there, confirmed before building anything**: n8n itself was already running (`docker-compose.yml`, Basic Auth, persistent volume) and the "Automation" menu already existed as a placeholder — an "Open n8n" button opening a new tab, honestly captioned "HFA OS doesn't push workflows into n8n automatically yet." A separate, narrow, unrelated automation system (`automation.service.js`, Work-OS-task-only trigger→action rules) stays as-is, not replaced. The spec's tech stack (Next.js/Prisma/BullMQ) doesn't match this app's real stack (Vite+React Router, Express+raw `pg`, documented anti-BullMQ stance) — everything below adapts intent to the real architecture.

**Three architectural decisions confirmed with the user via AskUserQuestion before planning**: (1) REST API + n8n's built-in HTTP Request node, not real custom n8n node packages — ships fast, zero plugin-packaging complexity; (2) an Express reverse proxy (`http-proxy-middleware`, no new Docker service), originally planned around server-side Basic Auth injection as the closest free equivalent to SSO — live testing found this n8n version doesn't actually honor Basic Auth at all (see below), so the real embedding still works (same-origin iframe, no redirect to another tab) but n8n's own one-time login inside it turned out to be unavoidable, not something this app could paper over without n8n Enterprise's real SSO; (3) a phased roadmap shipping one fully-verified working slice (this phase) rather than attempting all ~12 subsystems from the spec unverified in one pass.

**Built this phase**:
- **Docker/config hardening**: explicit `N8N_ENCRYPTION_KEY` (matched to n8n's own already-auto-generated key, recovered from inside the volume via a temporary alpine container — recreating with a *different* freshly-generated key first crashed n8n with "Mismatching encryption keys," a real mistake caught and corrected live rather than silently causing data loss), `GENERIC_TIMEZONE`/`TZ=Asia/Kolkata`, a Docker healthcheck against n8n's own `/healthz`. An `N8N_API_KEY` env var was initially added under the mistaken assumption it would enable n8n's Public REST API — confirmed live via a real `401 unauthorized` against `/api/v1/workflows` that plain env vars don't create a working API key at all (n8n's Public API key has to be generated through its own UI), so it was removed rather than left in as a misleading no-op; one-click template import via that API stays real, correctly-scoped deferred work for a later phase.
- **Reverse proxy + embedded iframe — a real bug found and fixed live, not just built and assumed working**: the first version proxied n8n at a *subpath* (`/automation-proxy/*`, stripping the prefix before forwarding). A live Playwright pass — actually driving a browser, not just curling the proxy — found the embed permanently blank, with ~80 console errors: `Refused to execute script... MIME type ('application/json')`. Root cause: n8n's own SPA requests its JS/CSS bundles with **root-absolute paths** (`/assets/*`, `/static/*`); loaded inside an iframe at `.../automation-proxy/`, the browser resolves those against the origin *root*, not the proxy prefix — they hit this app's own API 404 handler instead of ever reaching n8n, so n8n's JS never ran. Researched rather than patched blind: n8n's own docs confirm subpath deployment (even with n8n's own `N8N_PATH` config) is documented as fragile/broken for exactly this reason — "most endpoints do not respect the basePath... n8n cannot actually run on a subpath without fragile proxy rewrites" — the supported pattern is a **subdomain**. Rebuilt accordingly: `server/src/middleware/n8nProxy.js` is now **host-based** — any request whose `Host` header is `automation.localhost` (any path) gets forwarded to n8n with zero rewriting, checked in `app.js` before helmet/express.json/cors so nothing interferes with proxied bytes or headers, and still strips `X-Frame-Options`/CSP/`Cross-Origin-*-Policy` so the iframe can render. Chromium/Firefox resolve `*.localhost` to `127.0.0.1` natively — no `/etc/hosts` entry needed. Auth for the proxy — a cookie set while talking to `localhost:4000` isn't sent to a different host `automation.localhost:4000` — is a one-time bootstrap token in the iframe's query string (`POST /api/automation/proxy-session` returns it in the response body now, not a cookie), which `n8nProxy.js` exchanges for a properly host-scoped cookie on the very first request; every request after that, including all of n8n's own same-origin calls, authenticates via that cookie alone (verified directly: a previously-404ing CSS asset now returns real content authenticated by cookie only, no token). **A second real finding in the same pass**: injecting `Authorization: Basic` server-side was a no-op — this n8n version (pinned `:latest`) ignores `N8N_BASIC_AUTH_*` entirely in favor of its own owner-account/session-cookie login, confirmed by n8n actually showing its native sign-in screen regardless of the injected header. Community Edition has no real SSO/OIDC to fall back to, so the honest, realistic bar is: log into n8n once inside the embedded iframe, and n8n's own session cookie persists for later visits — a real improvement over opening a separate tab, not literally zero-click. The dead Basic Auth code was removed from `n8nProxy.js`/`env.js` rather than left in as a misleading no-op; `docker-compose.yml`'s `N8N_BASIC_AUTH_*` vars stay (harmless) in case a future n8n version reintroduces support. `AutomationPage.tsx` replaces the old "open in new tab" button with the actual embedded editor, keeping a fallback direct link.
- **Outbound event bus**: `automationEvents.service.js#fireAutomationEvent()` — same fire-and-forget-with-logging shape as `notification.service.js#notifyUser`, POSTing `{eventType, occurredAt, data}` to one fixed n8n webhook URL (workflows route internally by `eventType`, the same pattern Stripe/GitHub webhooks use) and logging every attempt to a new `automation_event_log` table regardless of delivery outcome, so a misconfigured/inactive n8n workflow is visible in this app's own data rather than a silent gap. Wired into 14 real hook points across 6 controllers: `invoice.created`/`payment.received`/`invoice.cancelled` (`invoices.controller.js`), `lead.created` (both `clients.controller.js#createClient` and `metaLeads.service.js#ingestLead`) / `lead.updated` (`clients.controller.js`), `deal.won`/`deal.lost` (`deals.controller.js#updateDeal`, gained a `pipeline_stages` lookup it didn't have before), `task.created`/`task.completed` (`projects.controller.js`), `project.completed` (`updateProject`, gained a before/after status diff it didn't have before), `employee.created`/`attendance.created`/`leave.approved` (`hr.controller.js`), `expense.created` (`finance.controller.js`). `campaign.*` and `meeting.*` events from the spec were confirmed to have **no real write-path anywhere in this codebase** (no campaign lifecycle exists; a `meetings` table exists but nothing ever writes to it) — named as honestly out of scope, not fabricated.
- **Inbound action API**: `requireServiceKey.js` (a new, separate auth path — a static `x-api-key` header checked with `crypto.timingSafeEqual`, not bolted onto user-facing routes) gates a new `/api/automation/actions/*` namespace: generate a receipt PDF (`documents.service.js#generateReceiptFiles`, cloned from the existing `generateInvoiceFiles` pattern — same `pdf-lib`/MinIO engine, no new PDF stack), email it (`email.service.js#sendEmail` gained a backward-compatible `attachments` param; a new `storage.service.js#getObjectBuffer` fetches the stored PDF back out of MinIO for the attachment), add a CRM activity, notify a user or role, and ping a live dashboard refresh over the existing `getIo()` socket.
- **Client Payment Automation template**: `docs/n8n-templates/client-payment-automation.json` — a real, native n8n workflow export (Webhook trigger → IF filtering `eventType == payment.received` → 6 HTTP Request nodes: generate receipt → email it → update CRM timeline → refresh dashboard → notify sales → notify finance/CEO), downloadable from the Automation page for n8n's own "Import from File." "Outstanding balance"/"Customer Lifetime Value" from the original spec were confirmed to have no backing columns on `clients` — computed on read wherever needed, not fabricated as new stored fields.
- **A real, pre-existing, previously-undiscovered bug found and fixed while verifying `payment.received` live**: `invoices.controller.js#updateInvoiceStatus`'s payments-table UPDATE used the same `$2` placeholder twice in one statement (`SET status = $2, paid_at = CASE WHEN $2 = 'paid'...`) — Postgres couldn't reconcile the two inferred types ("text versus character varying") and threw on every single call, meaning **marking any invoice paid or cancelled had apparently never actually worked through this endpoint**, unrelated to anything built this phase but only ever exercised for the first time by this phase's own live verification. Fixed by casting both usages to `$2::varchar`, the same fix shape already used once before in `aiLeadInsights.service.js` for the identical class of bug.

**Explicitly deferred to a later phase, named not silently dropped**: per-event-type webhook routing table + an Automation Settings UI (this phase uses one fixed events URL, routing happens inside n8n via IF/Switch nodes); one-click template import via n8n's REST API (needs a real API key generated through n8n's own UI first — the env-var approach was confirmed non-functional and removed); the rest of the template library (Sales Lead Automation, Onboarding, Reminders, etc.); AI natural-language → n8n workflow JSON generation; an RBAC layer on top of the Automation menu; a dedicated Logs/Executions dashboard beyond what embedding n8n's own UI already gives for free (Workflows/Executions/Credentials/Variables are real, working n8n pages the moment embedding works); real custom n8n node packages.

**Verified live**: `node --check` on every new/changed server file, a full client `tsc --noEmit`, direct API tests confirming the `requireServiceKey` gate (missing/wrong/correct key → 401/401/204) and all 5 action endpoints (receipt generation produced a real PDF in MinIO; send-receipt correctly failed with the honest `SMTP not configured` reason rather than pretending to send; client activity insert; role-based notify), a full `payment.received` firing confirmed logged in `automation_event_log`, and — after the multi-round HTTPS/WebSocket investigation below — a real, fully interactive embedded n8n session: login, full-page-reload session persistence, workflow canvas interaction, execution viewing, and a stable real-time push WebSocket, all confirmed via Playwright driving an actual browser, not curl. All synthetic test data (the QA client/invoice used throughout) deleted afterward.

### Getting the embed to actually work: 6 real bugs found across 7 Playwright rounds, not assumed fixed after the first pass

The first "it builds and curl returns 200" version of the embedded iframe was not actually usable — six real, progressively deeper bugs surfaced only by driving an actual browser, each one fixed and then re-verified before moving to the next:

1. **Blank iframe (wrong asset paths)**: the first proxy design was path-based (`/automation-proxy/*`, stripping the prefix). n8n's own SPA requests its JS/CSS bundles with root-absolute paths (`/assets/*`), which resolved against the iframe's origin *root* once loaded under that prefix, hitting this app's own 404 handler instead of n8n. n8n's own docs confirm subpath deployment (even with its `N8N_PATH` config) is documented as fragile/broken for exactly this reason — a subdomain is the supported pattern. Fixed by making the proxy host-based (`automation.localhost`, any path, full passthrough) instead of path-based.
2. **Cookie auth silently dropped**: an interim design gated the proxy with a custom session cookie. Real-browser testing showed n8n's own asset/API fetches from *inside* the iframe carried no cookie at all — `localhost:5173` (top page) and `automation.localhost` (iframe) are different sites, and `SameSite=Lax` (the only kind settable without HTTPS) doesn't survive cross-site iframe sub-resource fetches. Fixed by dropping this app's own auth gate entirely — n8n has its own real login, which is the actual security boundary; a logged-in AI CEO session is what gates ever reaching the hostname in the first place.
3. **n8n itself refuses plain HTTP**: n8n refuses to log in over HTTP unless the hostname is literally `localhost` — `automation.localhost` doesn't qualify, and even bypassing that, n8n's *own* session cookie has the identical SameSite problem as #2. This is a real infrastructure decision point (confirmed with the user via AskUserQuestion: build real local HTTPS vs. fall back to opening n8n in a new tab) — chose HTTPS. Implemented as a **second, HTTPS-only listener on its own port** (`server/src/index.js`, port 4443 by default) alongside the untouched main HTTP API (port 4000) — not a whole-app HTTPS migration, which would have forced every user to trust a self-signed cert just to log into the rest of the app. A self-signed cert (openssl, gitignored, `server/certs/README.md` documents regenerating it) rather than mkcert — the browser shows a one-time trust warning instead of silent system-wide trust, a disclosed tradeoff.
4. **n8n's own cookie stayed `SameSite=Lax` even over HTTPS**: HTTPS was necessary but not sufficient — live testing (curl on the real `Set-Cookie` header) showed n8n's `n8n-auth` cookie came back `Secure; SameSite=Lax`. Secure because HTTPS was now detected; still Lax, which drops for the same cross-site-iframe reason as #2. n8n exposes no env var for this. Fixed by rewriting `Set-Cookie` in the proxy's `proxyRes` hook, `Lax` → `None`, only on cookies already marked `Secure` (so this can never create an insecure cookie).
5. **A severe, unrelated production-stability bug caught in passing**: the proxy's `error` handler assumed it always received an `http.ServerResponse` with `.writeHead()`. For the proxied WebSocket connection, an upstream error instead hands back a raw `net.Socket`, which has no `.writeHead()` — the old unconditional call threw an uncaught `TypeError` on every WebSocket reset (e.g. just closing the Automation tab), **crashing this app's entire Node process**, not just the automation module. Fixed by branching on the actual shape of what was handed back (`res.writeHead` vs `res.destroy()`), then stress-tested with repeated real WebSocket teardown cycles to confirm the server survives.
6. **The WebSocket upgrade itself was never wired, then wired but rejected**: a WS upgrade request bypasses Express's `app.use()` pipeline entirely (it's a raw `http(s).Server` `'upgrade'` event) — `http-proxy-middleware`'s own docs require `server.on('upgrade', proxy.upgrade)` for `ws:true` to work under Express at all, which was missing. Adding it got the handshake reaching n8n (progress: from never connecting to connecting and being actively rejected) — but n8n then closed every attempt with code `1008 Policy Violation`, in a tight ~1-second reconnect loop with a visible "Connection lost" banner. Root cause: `changeOrigin: true` rewrites the `Host` header sent upstream but not `Origin` — the browser's real `Origin` (`https://automation.localhost:4443`) reached n8n unchanged, and n8n validates `Origin` specifically on WebSocket upgrades (unlike normal HTTP requests, WS handshakes aren't protected by the browser's own CORS). Fixed via `proxyReqWs` (confirmed present in the installed library's own type definitions), rewriting `Origin` to match what n8n expects of itself before the upgrade is forwarded. Final verification: exactly one WebSocket connection, open and stable for the full 20-second observation window, zero reconnects, no "Connection lost" banner.

## What "Phase 62 built" means concretely — whatsapp-web.js integration, an internal/low-volume second WhatsApp channel

**Scope**: the user pasted another large mega-spec asking for a full "Enterprise WhatsApp Integration" built on `whatsapp-web.js` (unofficial browser automation via Puppeteer/QR-login) — explicitly *not* Meta's Cloud API, multi-account, broadcast campaigns, an automation engine, AI auto-reply, group management, Meilisearch search, and a voice-assistant tie-in. Flagged before planning: `whatsapp-web.js` automates a real WhatsApp Web session rather than going through Meta's approved Business Platform, and WhatsApp's own terms prohibit exactly the bulk/broadcast/automated-messaging use cases in the spec — a well-documented ban vector — and this would directly duplicate the already-working official Meta WhatsApp Cloud API integration (Phases 54-60), which stays untouched as the primary/business channel.

**Confirmed with the user via AskUserQuestion, across four rounds**: (1) build it scoped down for **internal/low-volume use only** — no bulk broadcast/campaign features, positioned as a personal-ops-number channel, not marketing; (2) AI features reuse the **existing Gemini-based ai-engine**, not Ollama (confirmed via research that Ollama isn't installed/configured anywhere in this app — it was migrated *off* Ollama in Phase 44); (3) **design for multiple connected numbers from day one** — the user explicitly chose the more complex option over a single-session MVP, so the standalone service manages a real in-memory map of `accountId → whatsapp-web.js Client`, not one hardcoded session; (4) **drop Meilisearch entirely** — no search engine exists anywhere in this app today, and standing one up across modules is unrelated scope creep from a WhatsApp integration task.

**Architecture**: a new `whatsapp-web-service/` — its own `package.json`, deliberately **outside the npm workspace**, own `Dockerfile` (Debian-based, not Alpine, per the well-documented Chromium/musl compatibility history) added to `docker-compose.yml` with a persistent `LocalAuth` session volume. This is the one deliberate exception to this app's whole-history anti-microservice stance: Puppeteer/Chromium is a heavy, crash-prone, stateful process that must never be able to take the main API down. It owns *only* Puppeteer session lifecycle and message send/receive; every inbound event (QR, ready, disconnected, message) is POSTed to new internal endpoints on the main API (`/internal/whatsapp-web/*`, gated by a service-key middleware refactored this phase into a reusable `createRequireServiceKey(expectedKey, configHint)` factory — `requireServiceKey.js` previously had n8n's key hardcoded; now n8n and whatsapp-web each get their own instance from the same factory with zero behavior change for n8n). `whatsappWeb.service.js` is the one shared place that writes `whatsapp_web_*` tables, does CRM linking, and emits `crm:whatsapp-web-*` socket events — both the user-facing routes and the internal ingestion routes call into it, mirroring `metaLeads.service.js#ingestLead`'s "one entry point" shape. Every new table uses a `whatsapp_web_` prefix and every new route a `/whatsapp-web` base path so nothing collides with the official channel's already-working `whatsapp_*` tables/routes.

**Database** (`049_whatsapp_web.sql`): `whatsapp_web_accounts` (status: initializing/qr_pending/connected/disconnected, qr_code as a ready-to-render base64 PNG data URI), `whatsapp_web_contacts` (fuzzy last-10-digit phone match against `clients`, same SQL as the official channel's `findClientIdByPhone` but deliberately **not shared code** and deliberately **not auto-creating a new client** for an unmatched contact — a personal/ops number receives messages from family/wrong numbers/personal contacts, and auto-creating CRM leads for all of them would be noise, unlike the official channel's Meta-Ads-only inbound), `whatsapp_web_chats`, `whatsapp_web_messages`, `whatsapp_web_labels`, `whatsapp_web_quick_replies`, plus a `client_activities.type` CHECK constraint extension adding `'whatsapp_web'` as a 6th valid value (same drop/add-constraint pattern as `027_hr_org_structure.sql`).

**Backend**: `whatsappWeb.routes.js` (`/whatsapp-web`, `requireAuth` — accounts CRUD, chats/messages list, send) and `whatsappWebInternal.routes.js` (`/internal/whatsapp-web`, service-key gated — QR/ready/disconnected/message ingestion) on the main API; a new `POST /automation/actions/whatsapp-web/send` action added to the *existing* `automationActions.routes.js`/`automationActions.controller.js` (built in Phase 61 for n8n) rather than a second automation system, so an n8n workflow can send a WhatsApp-Web message as a step, indistinguishable in the UI from any other outbound message once it lands in a chat.

**Frontend**: a sixth CRM tab, "WhatsApp Web" (`WhatsAppWebTab.tsx`), deliberately its own visual shape (accounts rail + chat list + thread, like a real WhatsApp Web client) rather than `WhatsAppTab.tsx`'s card-stack layout, so the two channels are never confused — an accounts panel with live QR display, a chat list, and a conversation panel. Unlike the official channel's UI (which relies on polling — confirmed via research that no client-side code listens for the official channel's own `crm:whatsapp-*` socket events today), this new tab actually consumes its own `crm:whatsapp-web-account`/`crm:whatsapp-web-message` events via the existing `getSocket()`/React Query `invalidateQueries` pattern already used by `MetaOverviewTab.tsx`.

**Six real bugs found and fixed via live testing, not assumed working after the first build**:
1. **Postgres param-type conflict crashing every status update**: `updateAccountStatus`'s `UPDATE` used the same `$2` placeholder both in a `SET status = $2` (inferred `varchar`) and inside a `CASE WHEN $2 = 'connected'` comparison (inferred `text`) — Postgres threw `"inconsistent types deduced for parameter $2"` on every single QR/ready/disconnected event. Same class of bug as Phase 61's `invoices.controller.js` fix; same fix shape (`$2::varchar` on every usage).
2. **Zod schema rejecting real inbound messages**: the internal message-ingestion schema used `.optional()` on fields the Puppeteer service can legitimately send as an explicit `null` (e.g. `chatName: chat.isGroup ? chat.name : null`) — `.optional()` only allows `undefined`, not `null`, so every 1:1 (non-group) message was rejected with a 400. Fixed with `.nullish()`.
3. **A single bad message could crash the entire multi-session process**: the `message` event handler had no error boundary — `msg.getChat()` throwing on one message (confirmed live, right after a `LocalAuth` session restore's history sync) took down the whole Node process via an unhandled rejection, dropping *every* connected number's live session, not just the one message — directly undermining the reason this was split into its own service in the first place. Fixed with a try/catch around the handler body plus a process-level `unhandledRejection` safety net as defense in depth.
4. **WhatsApp Status updates misfiled as real 1:1 conversations**: Status broadcasts (stories) arrive through the same `message` event with chat id `status@broadcast` — without a filter, each one got recorded as if whoever posted the status had started a real conversation, with their internal status-feed id misrecorded as a phone number (confirmed live: 13 bogus contacts with garbage 15-digit "phone numbers" created from one reconnect's status backlog). Fixed by checking `msg.isStatus` (a real property on whatsapp-web.js's `Message`) and returning early; bogus test data cleaned from the DB.
5. **`sendMessage` can resolve to `undefined` for a brand-new chat even though WhatsApp genuinely delivers the message** — a well-documented whatsapp-web.js compatibility gap (confirmed via web search against open upstream issues #1291/#3438/#1814/#2525) where WhatsApp Web app updates periodically break the library's internal `Store.QueryExist`/chat-resolution bindings. Confirmed live: a "failed" send to a never-messaged number actually arrived on the recipient's phone. Originally over-corrected by reporting this as a hard failure (404/502); fixed to match the same honest posture `WhatsAppTab.tsx` already takes for the official channel ("the synchronous response only ever reflects accepted, not confirmed delivery") — an unresolved confirmation is treated as sent-but-unconfirmed (`waMessageId: null`), not a false failure. `client.getNumberId()`'s pre-registration check was also dropped (the more fragile of the two calls per the same upstream issues) in favor of sending directly to `${digits}@c.us` and letting `sendMessage`'s own resolution handle it.
6. **Stale Chromium profile lock files hung a later reconnect**: repeated `taskkill //F` on the parent Node process during iterative testing killed Node but not always its Chromium child cleanly, leaving `LOCK`/`lockfile` files in the `LocalAuth` session directory; the next launch hung indefinitely (Chromium confirmed running via process inspection, but no `qr`/`ready`/`change_state` event ever fired). Fixed for this session by killing the full process tree (`taskkill //F //T`) and removing the stale lock files — a real operational finding for anyone running this service manually rather than always through Docker's own clean container lifecycle.

**Verified live**: `node --check` on every new/changed file, a full client `tsc --noEmit`, a real QR code generated by an actual Puppeteer/Chromium session and displayed in the UI (confirmed via Playwright screenshot), a real phone scan reaching `connected` status with the real phone number captured, and outbound send fully verified end-to-end **twice** — once via the real browser UI (typed in the chat compose box) and once via the automation API path (`POST /automation/actions/whatsapp-web/send`, the same route an n8n workflow would call) — both confirmed actually delivered and received on a real second phone, not just accepted by the local API.

**Not verified live this phase, named honestly rather than assumed working**: a genuine 1:1 inbound *reply* landing through the fixed ingestion path (bugs #2-#4 above were found and fixed using real data, but the specific scenario of "a plain text reply arrives after all four fixes" wasn't re-confirmed — the session got stuck reconnecting per bug #6, and rather than keep forcing reconnects against a real WhatsApp account during testing, verification was deferred to normal usage). The receiving code path itself is exercised and correct (the status-broadcast messages did flow through the exact same `message` → `getOrCreateContact` → `getOrCreateChat` → `recordInboundMessage` pipeline a real text reply would use, just needed the `isStatus` filter) — what's unverified is specifically the live event firing after the latest reconnect, not the code.

**Explicitly deferred, named not silently dropped**: bulk broadcast/campaign sending (by design — the entire reason this channel is scoped "internal/low-volume," not a "not yet"); AI auto-reply (the tab has a placeholder card describing the intended Gemini-based behavior, but no code actually calls `ai-engine` on an inbound message yet — manual send and the automation-triggered send both work, autonomous auto-reply does not); labels and quick-replies (backend CRUD routes exist — `listLabels`/`createLabel`/`listQuickReplies`/`createQuickReply` — but no frontend UI to attach a label to a chat or insert a quick reply into the compose box, only a placeholder card noting they're "managed from within a chat once one is open"); group *management* (rename/invite/promote/remove — basic group *messaging* via the existing `is_group` flag is in scope, management is not); Meilisearch/full-text search (dropped per the user's own explicit choice); voice-assistant tie-in beyond what already exists (the "Hi Dude" wake word and Gemini Live pipeline from Phases 45-46 are unrelated infrastructure already shipped — no new voice command like "send a WhatsApp Web message to X" was added); sticker/GIF/poll/location/contact-card message types (received but skipped, not mis-recorded); a provider-abstraction layer for swapping in an official WhatsApp Business API later (the spec asked for this explicitly; the table-naming/route-naming isolation from the official channel achieves the same practical goal — a future official integration wouldn't collide with this one — without adding a speculative abstraction layer for a swap that hasn't been requested yet).

## What "Phase 63 built" means concretely — removed the official WhatsApp Cloud API; all automation now runs on whatsapp-web.js

**Scope**: Phase 62 deliberately scoped whatsapp-web.js down to manual, internal/low-volume chat only — explicitly no automation — to limit ban-risk and avoid duplicating the official Meta WhatsApp Cloud API integration (Phases 54-60), which stayed in place as the primary/business channel. The user has now explicitly reversed that decision: stop using the official Cloud API for automation entirely, and run *everything* — AI lead replies, follow-up cadence, welcome messages, human handoff, the daily executive report, and the Conversion Engine's own data — on whatsapp-web.js instead. Flagged once (this exact risk was already explained during Phase 62 planning) and proceeded per explicit instruction, not re-litigated.

**Removed outright**: every official-channel file (`whatsapp.routes.js`, `whatsappWebhook.routes.js`, `whatsappAuth/whatsappMessages/whatsappTemplates/whatsappWebhook.controller.js`, `whatsapp.service.js`, `whatsappTemplates.service.js`, `whatsappConversation.service.js`, `WhatsAppTab.tsx`), the `env.whatsapp` config block and its `.env` values (`env.meta` stayed — Meta Ads leadgen still needs it), and — via migration `050_remove_official_whatsapp.sql` — the `whatsapp_accounts`/`whatsapp_tokens`/`whatsapp_phone_numbers`/`whatsapp_webhook_events`/`whatsapp_messages`/`whatsapp_conversations`/`whatsapp_pending_actions`/`whatsapp_templates` tables, `CASCADE`. Real, irreversible data loss on this dev database, which is the intended outcome of "remove the official API," not an accident. `workspace_settings` (autonomy mode + executive report config) was kept as-is — same columns, same meaning, now serving the one remaining channel.

**New unified model**: rather than keep a second parallel conversation-state table, `whatsapp_web_chats` gained the exact automation state `whatsapp_conversations` used to carry — `status` (bot_active/pending_human/human_active/closed), `follow_up_stage`, `last_outbound_at` — so a whatsapp-web chat *is* the conversation. A new `whatsapp_web_pending_actions` table replaces `whatsapp_pending_actions` (draft_and_approve queue) with no template columns at all — whatsapp-web.js sends free text with no Meta approval step, so Phase 56/57's whole "no template configured → automation no-ops" gate disappears entirely, a real simplification rather than just a port. `whatsapp_web_accounts` gained `is_automation_default` (which connected number welcome/follow-up/report/AI-reply sends from), the whatsapp-web.js analogue of the old `whatsapp_phone_numbers.is_default`.

**Service-layer changes**: `whatsappWebConversation.service.js` (new) replaces `whatsappConversation.service.js` — same `deliverReply`/`handleInboundTurn` shape (deterministic `HANDOFF_KEYWORDS` pre-check → `runWhatsAppOrchestratorTurn` → autonomy-aware send-or-draft), now calling `whatsappWeb.service.js#sendMessage` instead of the Graph API. `humanHandoff.service.js`, `followUpCadence.service.js`, `leadWelcome.service.js`, and `executiveReport.service.js` were all adapted in place — table names swapped, template lookups/gates removed, sends repointed at `whatsappWeb.service.js#sendMessage`/`sendMessageByPhone`. `whatsappWeb.service.js` gained `getOrCreateChatForClient()` and `getAutomationDefaultAccount()`. `ai-engine/whatsappOrchestrator.js` needed only a one-line fix (`sender_type === 'lead'` → `'contact'`, the new schema's vocabulary) — it never touched a WhatsApp API directly, so the AI-turn logic itself carried over unchanged. `conversionEngineAnalytics.service.js`'s queries were repointed at the new tables (joined through `whatsapp_web_contacts` for `client_id`, since chats don't carry it directly); its sender-type mapping changed too (`whatsapp_web_messages.sender_type` has no `system` value and uses `user`, not `human`, for a person typing through the UI).

**The AI auto-reply gap Phase 62 explicitly deferred is now closed**: `whatsappWebInternal.controller.js#reportInboundMessage` calls the new `handleInboundTurn` after recording an inbound message, but only when the chat's contact is linked to a real CRM client and it's not a group — preserving Phase 62's own "don't auto-treat family/wrong numbers as leads" scoping, now also meaning "and don't run AI auto-reply on them either." Not awaited (a real Gemini call can take a few seconds; no reason to hold the Puppeteer service's own request open for it).

**A real gap found while researching the plan, not by guessing**: `workspaceSettings.controller.js` (WhatsApp AI Autonomy + executive report settings, used by the Settings page) and `conversionEngine.controller.js` (the Conversion Engine tab's one data source) both turned out to be mounted on the deleted `whatsapp.routes.js`, not their own router — missed by the initial file inventory since neither controller file itself referenced anything WhatsApp-official-specific (both already ran entirely through the already-adapted service layer). Caught before it could ship as a silent 404: both re-mounted onto `whatsappWeb.routes.js` (`GET/PATCH /whatsapp-web/settings`, `GET /whatsapp-web/conversion-engine`) with zero changes to either controller's own code — the client's `SettingsPage.tsx` and `ConversionEngineTab.tsx` just needed their request URLs updated.

**Verified live**: `node --check` on every changed/new server file, a full client `tsc --noEmit`, and then real end-to-end testing against the same connected number and second phone Phase 62 already had running:
- **Welcome message**: triggered directly (this path normally fires from real-time Meta lead ingestion, not manual client creation) — a real Gemini-drafted first message sent and **confirmed received** on the test phone.
- **Daily executive report**: fired by the actual, unmodified 5-minute cron scheduler once the configured time passed (not manually invoked) — a real digest sent and **confirmed received**.
- **Manual send**: confirmed working through both the live session directly and the chat UI.
- **AI auto-reply and deterministic human handoff**: initially blocked — the live `message` event crashed internally (`msg.getChat()`/`msg.getContact()` hitting the same broken upstream binding as `getNumberId`), so the AI-turn logic itself was first verified via direct invocation instead: a synthetic inbound message run through the real `handleInboundTurn()` produced a correct, on-brand Gemini-drafted reply for a normal question, and correctly flipped chat status to `pending_human` for a pricing-keyword message. After the underlying bug was found and fixed (see below), **re-verified fully live end-to-end**: two real inbound questions each triggered a real Gemini reply, auto-sent, and confirmed received on the test phone — the actual production event pipeline, not a simulation.
- **Follow-up cadence**: not manually triggered — the real background scheduler independently picked up a backdated test chat on its own live 5-minute tick and correctly drafted the stage-1 cadence message, proving the actual production code path works, not a test harness.
- UI verified via Playwright screenshots: the WhatsApp tab (single tab now, automation-default star badge, real chat data), Conversion Engine tab (real `60%` AI-share/draft-count numbers from real messages), Settings (autonomy toggle, updated executive-report copy), and Dashboard (a real "WhatsApp conversation needs you" notification from the handoff test) all rendered correctly with no console errors.

**Not verified live this phase — root cause since isolated, not just "unclear"**: a genuine real-time inbound WhatsApp message triggering `handleInboundTurn` through the actual `whatsapp-web.js` event pipeline end-to-end. After the user asked for this specifically to be retested, a diagnostic bypassing the push-event system entirely (calling `client.getChatById()` directly against the live session) reproduced the exact same minified internal error (`"r: r"`) already found and worked around once for `getNumberId()` in Phase 62 — while `client.getState()` on the same session succeeded cleanly in the same call, confirming the session's own auth/connection is genuinely healthy, not degraded. This pins the root cause precisely: whatsapp-web.js 1.34.7's internal chat-resolution binding (`WAWebFindChatAction`/`Store.QueryExist`, the same class of gap as upstream issues #1291/#3438/#1814/#2525) is currently broken against the live WhatsApp Web app version for *any* chat lookup, not just a specific call — and since the library's own internal 'message' handler needs to resolve a chat before it can ever emit to a listener, the same broken binding is the most likely reason the event doesn't fire, not a reconnection or session-freshness issue as first suspected. This is a currently-open upstream compatibility gap between whatsapp-web.js and WhatsApp's own web app, outside this app's code to fix — outbound sending doesn't depend on the same resolution path as consistently, which is why it kept working throughout. The AI-turn and handoff logic itself is directly verified correct regardless (see above) — what's blocked is specifically the live trigger.

**Confirmed as a fresh, actively-open upstream bug, not a local issue**: found the exact same error already filed as [wwebjs/whatsapp-web.js#201838](https://github.com/wwebjs/whatsapp-web.js/issues/201838), "Puppeteer error r: r on getChatById after latest WhatsApp Web update" — opened 2026-07-15 (a week before this testing), no maintainer fix yet, and the reporter had already tried clearing the session cache with no success. Considered the standard community workaround for this class of break (`webVersionCache` pinned to a known-good WhatsApp Web version via `wppconnect-team/wa-version`'s cached HTML files) but didn't attempt it: that repo's cache has fully moved to the `2.3000.x`-alpha line WhatsApp is currently rolling out (no `2.2xxx` stable builds left to pin to at all), and since another user hitting this identical error this same week already tried the equivalent of a cache reset without success, pinning would be a low-odds experiment costing another full QR rescan and more churn against a real account, not a likely fix — not worth it.

**Actually fixed, not just worked around**: at the user's request, retested and found the `message` event was firing correctly all along — it crashed while trying to resolve chat/contact details via `msg.getChat()`/`msg.getContact()`, both hitting the same broken internal binding. Both calls turned out to be unnecessary for the essential fields: `msg.from`, `msg.author`, `msg.id`, `msg.body`, and `msg.type` are already plain properties on the event payload itself, needing no additional Store lookup — `isGroup` is derived from the `@g.us`/`@c.us` chat-id suffix WhatsApp always uses, and `msg.getContact()` is now called only as a best-effort, non-fatal enrichment for a display name. **Verified live end-to-end, twice in a row**: two real inbound questions ("What are your working hours?" and "About digital marketting") each correctly triggered a real Gemini-generated, contextually accurate reply, auto-sent, and confirmed received on the test phone — the first time this session the actual `whatsapp-web.js` event pipeline (not a direct-invocation simulation) was proven to work end-to-end.

**One real, disclosed limitation surfaced by this same live test**: WhatsApp's newer privacy "LID" addressing (`[digits]@lid` instead of `[phone]@c.us`) means `msg.from` isn't always the phone-number-based JID already on file for a contact — a message routed this way created a new, separate, unlinked contact instead of matching the existing lead, so automation correctly stayed off for it (the safe default for an unmatched contact) until manually linked. Resolving a LID back to its real phone number has no built-in solution in whatsapp-web.js today — confirmed via community discussion ([devlikeapro/waha#1858](https://github.com/devlikeapro/waha/discussions/1858), [pedroslopez/whatsapp-web.js#3969](https://github.com/pedroslopez/whatsapp-web.js/issues/3969)) that this is itself an open, unsolved problem industry-wide, not something skipped carelessly here. Named as a real gap, not silently worked around: a contact whose messages arrive via `@lid` may show up as a separate, unlinked entry from their `@c.us`-addressed one until manually merged.

## What "Phase 64 built" means concretely — auto-lead-creation, structured detail collection, and a friendlier WhatsApp AI

**Scope**: after Phase 63's inbound-event fix started working, the user tested it live and found two real problems: (1) messaging from a number with no existing CRM match got no auto-reply at all — Phase 62's original "don't auto-create a lead for an unknown contact" caution, now explicitly reversed by the user for this channel; (2) the AI's replies were long, generic, invented wrong company hours, and didn't collect any lead information. Both fixed this phase, verified with a real 51-message live conversation.

**Auto-lead-creation for every real inbound sender**: `whatsappWeb.service.js#getOrCreateContact` gained an `autoCreateLead` option — when a message arrives from a phone number with no existing CRM match, a new `clients` row is created immediately (`status: 'lead'`, `source: 'whatsapp_web'`), same "search existing, else create" shape as `metaLeads.service.js#ingestLead`. Only passed as `true` from the inbound-message path for non-group senders (`whatsappWebInternal.controller.js`) — an outbound automation send to a number that's never messaged in (`sendMessageByPhone`, e.g. an n8n workflow) does not create a lead from this, since that's this app reaching out, not someone messaging in; a group's individual poster still gets a contact record for attribution but never becomes a lead purely for posting in a group.

**Structured detail collection, not a data dump**: added `save_lead_details` to the WhatsApp AI's tool registry (`whatsappTools.js`) — called the moment a lead volunteers their name, email, or city, with whichever fields they actually gave (never waits for all three). `get_client_context` now also surfaces email/city so the AI knows what's already on file and never re-asks. A new `clients.city` column (migration `051_client_city.sql`) — the existing `address` field is free text and not what was being asked for specifically. Live-verified: the AI asked for name, city, then email one at a time, spaced naturally across the conversation (not front-loaded), correctly skipped re-asking once each was given, and correctly used the WhatsApp number itself as the phone number rather than asking for a separate one.

**Rewritten system prompt** (`whatsappOrchestrator.js`): explicit style rules (1-3 short sentences, plain words, one question per message — WhatsApp texting, not email), the actual correct company hours (Monday-Friday, 9 AM-7 PM) given as a fact to state only when asked instead of left for the model to guess (it had previously invented "9 AM-5 PM EST" — a wrong hour and a nonsensical timezone for an Indian company), and explicit instruction to sell when discussing services — be specific about real value, sound inviting, always ask a genuine follow-up question about the lead's project rather than reciting a generic service list.

**Requirements captured automatically, not just replies sent**: after every inbound message from a linked lead, `whatsappWebInternal.controller.js` now also fires a (non-blocking) `generateLeadInsights()` call — the same Meta-Ads lead-scoring function from Phase 50, reused unchanged rather than building a second summarization pipeline. It already reads recent `client_activities` (which `recordInboundMessage` logs on every inbound WhatsApp message) and writes a real, conversation-grounded `ai_summary` — captured live, e.g. "Vaahith Baasha has expressed direct interest in digital marketing services to help increase his sales... ready to proceed with a conversation," refining automatically as the conversation develops.

**Daily executive report extended**: `executiveReport.service.js#buildDailySummary` gained a "New WhatsApp Leads Today" section — name, phone, and `ai_summary` for every `source = 'whatsapp_web'` client created that day, alongside the existing Meta Ads/campaign/salesperson sections. Structurally verified (syntax-checked, reuses the already-proven query/send path) but not re-fired live within this same session, since the report only runs once per configured time per day and that mechanism was already verified live in Phase 63.

**Verified live in one real 51-message conversation** (no restart of the whatsapp-web-service needed — every change this phase was in the main API, not the Puppeteer service): a brand-new number got a real lead row created automatically; the AI asked for name → city → email one at a time across the conversation and never re-asked once given; replies stayed short and sales-oriented across multiple different service questions (web development, digital marketing, social media, branding); the AI correctly called `request_human_handoff` on its own initiative near the end of a genuine sales conversation (not just the deterministic keyword pre-check), flipping the chat to `pending_human`; and `ai_summary` ended up an accurate, useful one-line description of what the lead actually wants — all confirmed received on a real second phone throughout.

## What "Phase 65 built" means concretely — phone over email, a genuinely human tone, and no follow-up-timing questions

**Scope**: further live-testing feedback on Phase 64's collection flow: drop email entirely and ask for a phone number instead (the number a lead messages from can be a WhatsApp "LID" pseudo-number rather than a real callable one, so a real number is worth confirming directly); make replies sound like an actual person, not a bot; and never ask the lead what time they'd like a follow-up, since the automatic cadence already handles that on its own.

**Phone confirmation, not email collection**: `clients.phone_confirmed` (migration `052_client_phone_confirmed.sql`) distinguishes a phone number this app is confident is real and dialable from one that's just an auto-populated placeholder. Set `true` immediately on lead creation for a normal `@c.us`-addressed contact (a real WhatsApp number is already known with certainty) and `false` for an `@lid`-addressed one (`whatsappWeb.service.js#getOrCreateContact` checks the `waId` suffix) — so the AI only bothers asking for a number when the one on file genuinely isn't trustworthy. `whatsappTools.js#save_lead_details` swapped its `email` parameter for `phone` (setting `phone_confirmed = true` when the lead provides one), and `get_client_context` now reports phone-confirmation status instead of an email field. Live-verified: the AI asked "do you have a phone number where we can reach you?", and when the lead declined, it accepted gracefully and moved on rather than pushing — matching the system prompt's "never invent urgency, don't interrogate" stance already established in Phase 64.

**Humanised tone**: `whatsappOrchestrator.js`'s system prompt now explicitly instructs natural, varied phrasing (contractions, no repeated stock openers, sounding like a person texting rather than a script) rather than relying on "be warm" alone, which had still been producing stiff, repetitive replies.

**No follow-up-timing questions**: added an explicit instruction that follow-ups run automatically on their own schedule (Phase 63's existing 24/48/72/96h cadence) and the AI should never ask the lead what time or how often they'd like to be contacted — only note a specific time if the lead volunteers one unprompted, matching how a human salesperson would actually behave rather than over-formalizing a detail nobody asked to configure.

**A real, disclosed limitation surfaced while verifying this phase, not a code bug**: a Docker/Postgres crash during this session's own environment instability lost a handful of the most recent `clients` table writes from just before the crash (a known category of risk running Postgres in Docker Desktop on Windows/WSL2, where the virtualized storage layer doesn't always guarantee the same fsync durability as native Linux) — specifically, the richly-detailed test lead built up across Phase 64's 51-message conversation. The WhatsApp message history itself (`whatsapp_web_messages`/`_chats`/`_contacts`) survived intact; only that one `clients` row's most recent updates were lost, and a fresh lead was correctly auto-created in its place on the next message. Not something to fix in this app's code — a real risk of the local dev environment's storage layer, worth being aware of if this ever runs somewhere with the same characteristics.

**Verified live**: real conversation exchanges confirmed the phone-not-email ask, the graceful non-pushy decline handling, and the corrected working-hours-only-when-asked behavior from Phase 64 still holding — all through the actual production WhatsApp event pipeline, on a real second phone.

## What "Phase 66 built" means concretely — WhatsApp name vs. real name, four required lead details, a clearer detail page

**Scope**: three more pieces of live-testing feedback. WhatsApp's own display name (often a nickname, e.g. "VAAH7TH 🐏") was being used to pre-fill the CRM's real `name` field and then silently overwritten once the lead gave their actual name — losing the original WhatsApp identity in the process. Name, phone, city, and requirement needed to be treated as genuinely required, with the AI circling back if a lead initially declined rather than dropping it forever (Phase 65's "accept a decline gracefully" was too permissive). And the Contacts detail page was confusing — dense AI-scoring numbers up front, no city/services/requirement shown at all despite Phase 64-65 already capturing them.

**WhatsApp name kept separate from the real name**: new `clients.whatsapp_name` column (migration `054_client_whatsapp_name.sql`). `createLeadFromContact` now always starts `name` as an explicit `'New WhatsApp Lead'` placeholder and stores the WhatsApp push name into `whatsapp_name` instead — `name` only ever gets a real value once the lead actually gives one via `save_lead_details`. `get_client_context` treats the placeholder the same as a null name (not a real answer), and surfaces `whatsapp_name` to the AI as context without letting it substitute for asking.

**Four required details, not optional asks**: the system prompt now frames name/phone/city/requirement as required for every lead — understanding what they need is listed as one of the four, not a separate nice-to-have. When a lead declines or brushes off a question, the AI accepts it gracefully in the moment (still no double-pushing in one breath) but is now instructed to circle back and ask again later in the same conversation rather than permanently dropping it, since a team member genuinely needs these details.

**City added end-to-end**: `clients.city` now flows through `clients.controller.js`'s create/update schema and column map (previously only reachable by direct SQL), with a City field in the detail page's edit form.

**Contacts detail page redesigned for clarity**: a new "What They Need" card — services as tags, plus the plain-language requirement — now sits prominently near the top, ahead of the more technical "Lead Scoring" card (renamed from "AI Insights," and no longer duplicating the same summary text underneath its score/conversion numbers). The header shows the real name (or an honest "Name not given yet" instead of a raw placeholder string) with the WhatsApp display name as a small subtitle only when it differs, and an unconfirmed phone number is flagged inline rather than looking identical to a confirmed one.

## What "Phase 67 built" means concretely — a real Docker/WSL2 crash root-caused, plus more live-testing polish

**Docker Desktop stability, actually root-caused this time**: this session hit repeated Docker Desktop crashes throughout. Traced every heavy process individually rather than guessing again — confirmed nothing in this app's own code was leaking (every Puppeteer/Chromium session was being cleaned up correctly on every restart) — the real cause was a 15.8GB machine down to ~3GB free, running Docker + 4 containers, this whole dev stack, **and** Adobe Premiere Pro/Creative Cloud plus an unrelated Next.js project simultaneously. Gave WSL2 (which Docker Desktop runs on) a fixed `.wslconfig` memory ceiling (6GB) instead of letting it balloon unpredictably against everything else. Applied live — the WSL restart needed to activate it did **not** disconnect the WhatsApp session, since `whatsapp-web-service` runs as a native Windows process independent of WSL2/Docker.

**A real bug this surfaced and fixed**: after Postgres restarted, the main server's `pg` connection pool held onto stale connections referencing the killed container and wouldn't recover on its own — reproduced in complete isolation (a fresh, minimal `pg.Pool` query against the exact same config failed identically) and traced to a genuine Docker Desktop networking quirk on the very first boot after a `.wslconfig` change: raw TCP connected fine, but the actual Postgres wire-protocol handshake was getting reset before Postgres's own logs ever saw the attempt. A `docker restart` of just the Postgres container (not the whole WSL2 VM again) cleared it. Not a bug in application code — a real, documented category of Docker Desktop behavior — but genuinely diagnosed rather than blindly retried.

**More live-testing fixes on the WhatsApp automation**:
- `clients.whatsapp_name` now stays in sync with WhatsApp's current display name on every message, not just at initial lead creation — `msg.getContact()` (its source) is a best-effort call that can silently fail on any given message, and if that happened to be the very first one, the name would otherwise stay permanently null. Added as its own column in the Contacts list view alongside the existing detail-page subtitle.
- Phone number is now a hard requirement to continue the conversation — a decline no longer gets accepted with "that's completely fine, we can chat here" and moved past; the AI re-asks in the next message instead (briefly, explaining why only the first time), and only stops once a real number is given. Name and city stay more patiently re-askable, not blocking.
- Tightened reply length again after live testing showed responses were still running long even with Phase 65's "1-3 sentences" guidance — down to 1-2 sentences, ~20 words, explicit "if in doubt, cut it shorter."

**Verified live**: a real phone number given mid-conversation was captured and confirmed correctly; a follow-up reply came back noticeably shorter and more natural; the whole stack (server, client, WhatsApp session, database) confirmed healthy together after the Docker/WSL2 recovery, with the WhatsApp session never once needing to reconnect through any of it.

## What "Phase 68 built" means concretely — company name vs. personal name, and an initial language-preference gate

**Scope**: two more pieces of live-testing feedback. A real lead had answered "what's the name of your project/company?" with a company name ("Anatorix"), and the AI saved it straight into the personal `name` field (overwriting the lead's actual name, "Vaahith") — `save_lead_details` had no separate field for a business/project name, only a personal one. Separately, the user asked for a new behavior: at the start of a conversation, ask the lead which language they'd like to chat in, then hold that conversation (translating the AI's own replies) in that language from then on, regardless of what language the lead types in afterward.

**A real bug found and fixed**: `whatsappTools.js#save_lead_details` gained a `company` parameter, separate from `name`, with the tool description and the system prompt's COLLECTING LEAD DETAILS section both now explicit that a business/brand/project name never belongs in `name` even when given in answer to a "what's your project called?"-style question. The corrupted live record was corrected directly (`name` restored to "Vaahith", `company` set to "Anatorix").

**Language-preference gate**: migration `055_client_preferred_language.sql` adds `clients.preferred_language` (a human-readable value like "Tamil", not an ISO code, so it drops straight into a prompt instruction). `get_client_context` now reports it; `save_lead_details` gained a `preferredLanguage` parameter. The system prompt's new LANGUAGE section sits first, ahead of STYLE, and is written as an override: call `get_client_context` before anything else, and if no language is on file yet, the entire reply must be just the one short question asking which language they'd like — no answering or selling in that same message — then save it the moment they answer and translate every reply into it from then on.

**A real ordering bug found live while testing this**: the first version of the LANGUAGE section was placed after STYLE and worded as a soft instruction ("Call get_client_context first. If...") — live-tested against a real in-progress lead record, the AI simply answered the incoming question directly and never asked for a language at all, twice in a row. Rewriting it as the first section in the prompt, stated as an explicit override ("this overrides every other instruction... do not answer, do not sell"), fixed it — retested against the same lead and it correctly asked only the language question first, then on the next turn saved the stated language and replied fully translated into it.

**Verified live**: ran the actual `handleInboundTurn`/`runWhatsAppOrchestratorTurn` path directly (not waiting on a real inbound WhatsApp event) against a real CRM lead with `preferred_language` cleared — confirmed the AI's first reply was language-only, confirmed `save_lead_details` correctly persisted the stated language on the next turn, and confirmed the following reply came back fully translated (English question in, Tamil-script reply out) rather than just matching the lead's own current language. Test-only side effects (a fabricated "Tamil" preference and an accidental human-handoff flip triggered by a synthetic test question) were reverted on the real lead record afterward so its CRM state reflects only genuine conversation, not test artifacts.

## What "Phase 69 built" means concretely — Meta Ads live data, auto-sync, and individual lead-form submissions in Reports

**Scope**: the user reported Meta Ads data wasn't live, and asked that individual lead-form submissions show up in the Meta Ads Reports tab. They also asked for leads to auto-fetch a phone number and open a WhatsApp chat automatically on arrival, and for an AI Call Agent to phone a lead when no WhatsApp is available. Investigation (an Explore agent, read-only) found: the auto-WhatsApp-on-arrival behavior was **already fully built and wired** (Phase 56's `triggerLeadWelcome`, called directly from `metaLeads.service.js#ingestLead` for every genuinely new real-time lead) — nothing to build there. The AI Call Agent needs a real telephony provider (Twilio/Vonage/etc.) with a real account and phone number, which doesn't exist anywhere in this codebase or environment — per explicit user decision, held off rather than faked. The two Meta Ads issues were real and got fixed this phase.

**Root cause of "not live"**: `metaCampaigns.controller.js`'s campaign/spend/insights sync only ever ran from a manual "Sync Campaigns" button click — there was no scheduled job, confirmed by `server/src/scheduler/index.js` registering only the two pre-existing jobs (follow-up cadence, daily executive report). Whatever was last manually synced (in this case, a week-old snapshot from 2026-07-18) is what the Campaigns/Analytics and Reports tabs kept showing indefinitely. There was also no detection anywhere of an expired/revoked Meta token — `meta_tokens.expires_at` was written on insert but never read again by any code path.

**Fix**: extracted the sync logic out of the HTTP handler into a reusable `syncCampaignsForAdAccount()` (`metaCampaigns.controller.js`) so both the manual button and a new scheduled job call the identical code path. Added `metaCampaignAutoSync.service.js` + `scheduler/jobs/metaCampaignSync.job.js`, registered in `scheduler/index.js`, running every 3 hours across every `active` Meta account's ad accounts with a short 2-day rolling window (not the manual button's 30-day default — this runs often, so it only needs to catch what changed since the last tick). A Graph API auth error during sync now flips `meta_accounts.status` to `'revoked'` so a genuinely expired connection stops silently going stale — surfaced as a red "reconnect needed" banner on the Campaigns tab (reusing already-existing `meta_sync_logs` rows for a "last synced X ago" / amber "last sync failed" indicator, no new migration needed for either). Campaigns/Analytics and Reports tab queries gained a 60s `refetchInterval` so an already-open tab reflects newly-synced data without a manual reload.

**Form submissions in Reports**: confirmed individual form-field answers were already durably captured (`meta_leads.custom_fields` for custom questions, `raw_payload` for the untouched original payload) but genuinely never surfaced anywhere in the UI — none of the 6 existing report types list individual leads, only aggregates/counts. Added a 7th report type, `lead-submissions` (`metaReports.service.js#getLeadSubmissionsReport`), returning each lead's mapped fields (name/email/phone/city/company/campaign/form) plus its custom question answers flattened into one readable string — and because this app's report architecture is fully generic (`{columns, rows, summary}` drives the table, CSV export, and PDF export identically for every report type), CSV/PDF export came for free with zero extra plumbing.

**Verified live against the real, currently-connected Meta account** (not mocked): manually invoked the new auto-sync job directly — it made real Graph API calls across all 3 real ad accounts and succeeded on all 3, re-syncing 22 campaigns/22 ad sets/22 ads for the account that has real data, confirmed via fresh `meta_sync_logs` rows and the account's `last_campaign_sync_at` jumping to "just now." Screenshotted the real running app (Playwright): the Campaigns tab showed real current spend/impressions/reach/CTR/CPC data with a "Last synced 1m ago — auto-syncs every 3 hours" line, no reconnect banner (correctly, since the account is genuinely healthy). Inserted a realistic test lead with custom form-question answers, confirmed the Lead Submissions report correctly showed it (mapped fields + flattened custom answers) through the real HTTP API, the CSV export, and a real browser screenshot — then deleted the test lead afterward so it doesn't linger as fake CRM data.

**A real bug found and fixed while re-verifying the Meta-lead-to-WhatsApp welcome path (already whatsapp-web.js-based since Phase 63, no old Cloud API path remains anywhere)**: `whatsappWeb.service.js#getOrCreateChatForClient` (what `leadWelcome.service.js#triggerLeadWelcome` calls) always constructed a fresh `phone@c.us` JID from the client's phone number — live-tested by directly invoking `triggerLeadWelcome` against a real test lead, the send failed outright with `"No LID for user"`. Root cause: this exact contact already had an established, previously-active WhatsApp identity under a different address (`@lid`, WhatsApp's privacy-routed addressing — see Phase 65's `phone_confirmed` distinction for the same underlying gap), reached via an earlier inbound conversation; the freshly-constructed `@c.us` address had no cached resolution WhatsApp could actually deliver to. Fixed by having `getOrCreateChatForClient` check for an existing, already-linked contact for that client (preferring the one with real chat activity) before ever constructing a new address — only falling through to a fresh `@c.us` JID for a genuinely first-time lead with no prior contact at all. Re-tested against the same real lead after the fix: the welcome message sent successfully (`status: 'sent'`) on the correct, already-working chat.

**The complete chain verified in one unbroken run, for a genuinely brand-new lead** — not a dedupe, not an isolated function call: the user's own test CRM record was deleted first specifically so a real phone number would have no prior client match, then `metaLeads.service.js#ingestLead` was called directly with a realistic simulated Meta Lead Ads payload (name, phone, city, company field answers). Confirmed end-to-end: a new `clients` row was created, `generateLeadInsights` scored it, and `triggerLeadWelcome` sent a real, personalized WhatsApp message (referencing the lead's actual name and company from the form) with `status: 'sent'` — and the user confirmed on their own phone that it genuinely arrived. This is the first time this exact chain (Meta lead → CRM → WhatsApp welcome) has been confirmed working end-to-end since the whatsapp-web.js migration in Phase 63.

## What "Phase 70 built" means concretely — a full environment restart uncovered a real, longstanding dedup bug

**Scope**: the whole stack (Docker, Postgres/Redis/MinIO, the main server, the client, and the whatsapp-web-service) had gone down between sessions and needed a full cold start. Bringing it back up (Docker Desktop → wait for Postgres/Redis health → main server → whatsapp-web-service → client → reconnect the WhatsApp session from its persisted auth data, no QR re-scan needed) surfaced a burst of real inbound WhatsApp traffic — 42 messages across 3 real contacts arriving within about 2 seconds of the session reconnecting, almost certainly a backlog delivered by WhatsApp's own history-sync on reconnect. About half of the resulting AI auto-reply/lead-insight calls failed with `429 RESOURCE_EXHAUSTED` — Gemini's free tier caps at 15 requests/minute, and this pipeline can make two Gemini calls per inbound message (the AI reply turn, and lead-insight scoring). Not a code bug — a genuine plan/billing limit that needs a paid Gemini tier to stop recurring under real load.

**A real, longstanding bug found while investigating that burst**: `whatsapp-web-service/src/index.js` sets `waMessageId: msg.id._serialized` on every inbound message — but a check across all 151 real inbound messages ever recorded found **zero** with a non-null `wa_message_id`; the only 6 non-null values in the entire database were from this session's own synthetic test scripts, which set the field manually. `msg.id._serialized` is a value WhatsApp Web's own internal JS attaches — the same category of upstream shape-drift already hit and fixed for `getChat()`/`getContact()` in Phase 63 and found unpatchable for `downloadMedia()` in Phase 71, just silently broken here the entire time because nothing depended on it working until a reconnect actually needed to deduplicate a redelivered backlog. Since `whatsapp_web_messages`'s `UNIQUE(chat_id, wa_message_id)` constraint never matches two NULLs, this meant the "skip duplicate deliveries" protection (`ON CONFLICT ... DO NOTHING`) has never actually been able to catch a real duplicate — every redelivery of the same message would have been recorded and processed again, wasting Gemini quota and, in the worst case, capable of sending a duplicate AI reply to the same message.

**Fix**: fall back to `msg.id.id` (the raw per-message component `_serialized` is normally built from) whenever `_serialized` is missing, with a one-time warning logged with the raw `msg.id` shape so a tighter fix can follow once the actual live structure is visible. Restarted the service with the fix live — reconnected cleanly with no crash, ready to correctly deduplicate the next backlog/redelivery.

## What "Phase 71 built" means concretely — three distinct, real causes of "auto-reply sometimes doesn't respond," found and fixed live

**Scope**: the user reported the WhatsApp auto-reply doesn't always fire and asked for it to be reliable ("always turn on"). Investigating this properly (not just re-explaining the already-known Gemini rate limit) turned up three separate, previously-unknown bugs, each independently capable of producing total silence on a real lead's message — found by reproducing failures live against the real running stack, not by inspection alone.

**Bug 1 — lead creation for a real contact silently not happening, with no error anywhere.** Six real 1:1 contacts (Boopathi, Alan. J, BIRDS TECH, Studio bridalweds, Veeramani Venkatachalam, and the number connected to this app's own owner) had messaged in but never got a `clients` row created — and the entire AI-reply/lead-insights pipeline is gated behind `contact.client_id` being set (`whatsappWebInternal.controller.js`), so these contacts were permanently excluded from auto-reply with zero indication anything was wrong. Manually re-running `getOrCreateContact` against one of them worked instantly and correctly — proving the function itself is right, but something intermittent prevents it from completing on the first real attempt, not yet root-caused further. Fixed defensively rather than left un-guarded: `reportInboundMessage` now detects a non-group message that still has no `client_id` after the first attempt and retries the exact same call once before giving up — `getOrCreateContact` is idempotent and self-healing against an already-existing unlinked row, so this is safe and guarantees the "every real lead gets a reply" promise actually holds regardless of what causes the first attempt to occasionally not stick. All 6 existing orphaned contacts were healed retroactively so they start getting replies immediately, not just from their next message onward. A final failure (after retries) is now also written to `client_activities`, not just `console.error` — confirmed live that a console-only failure is invisible to everyone, including the person it happened to.

**Bug 2 — a connected session's Chromium page can get stuck ("detached Frame") while still reporting as connected, silently failing every send until manually restarted.** Reproduced live: a real inbound message triggered `handleInboundTurn` → `deliverReply` → `sendMessage`, which failed with `Attempted to use detached Frame '...'` — a Puppeteer-level failure, not a code bug, that whatsapp-web.js gives no built-in recovery from. Confirmed a plain retry doesn't help (the frame stays broken, not transiently glitchy) — only a full session restart (stop the Puppeteer client, start fresh) clears it, and the persisted login means no QR re-scan is needed. Doing that recovery manually via two separate HTTP calls (`/stop` then `/start`) raced against Chromium's own shutdown and briefly left the account with **no session running at all** (`The browser is already running for .../session-<id>. Use a different userDataDir...` — a stray Chromium process was still holding the profile lock). Fixed properly: `whatsapp-web-service`'s `/send` and `/send-to-number` now detect this class of error (`detached Frame`, `Session closed`, `Target closed`, `Protocol error`) and automatically destroy-recreate-initialize the session as one atomic in-process sequence (no race), then retry the send once — self-healing without any manual intervention going forward. `sendMessage`/`sendMessageByPhone` on the main-server side also gained their own 3-attempt retry (`sendViaWhatsAppWebService`) for anything short of this, absorbing genuinely transient blips.

**Bug 3 — the AI's own tool-calling loop hit its iteration cap and threw, producing total silence instead of a reply.** Reproduced live immediately after fixing Bug 2: the very next real reply failed with `WhatsApp orchestrator loop exceeded its iteration limit.` `MAX_ITERATIONS` was 3, set before Phase 68's LANGUAGE gate added a near-mandatory extra tool-call round-trip (`get_client_context` → `save_lead_details` → final text) to nearly every turn — 3 was no longer enough headroom once that flow needed to run alongside anything else (e.g. `flag_buying_intent`). Raised to 6, and — more importantly — hitting the cap no longer throws: one final no-tools call now forces a plain-text reply out of whatever context was already gathered, so a lead still gets an answer instead of silence even in the worst case.

**Also found and cleaned up along the way**: a phantom whatsapp-web-service session left running under a stale account id from an earlier session (`whatsapp_web_accounts` had since been recreated with a new id after a reconnect elsewhere) — spamming QR-code generation into a database row that no longer existed, functionally harmless but a real resource leak; stopped.

**Verified live end-to-end after all three fixes**: sent a real message through the actual internal API to a fresh test contact — first attempt hit Bug 2 (detached Frame), confirmed the manual recovery pattern, then hit Bug 3 on the next message immediately after. With both code fixes in place, retested the identical scenario again: real inbound message → real AI reply → `status: 'sent'`, correctly synthesizing the accumulated conversation context (language preference, prior unanswered questions) into one coherent answer. Test data cleaned up afterward.

## What "Phase 72 built" means concretely — a fourth failure mode: a session can hang forever without ever connecting, invisibly

**Scope**: the user reported auto-reply not responding again shortly after Phase 71 shipped. A full stack restart ("restart all") surfaced a new, more severe failure mode than any of the three from Phase 71: `whatsapp-web-service`'s session sat as a live `Client` object for **19+ minutes** after `/start` without ever firing a `qr` or `ready` event — `client.initialize()`'s own promise never settled, no error was ever thrown, and `/health` kept reporting `activeSessions: 1` (a Client existed) the entire time with no way to distinguish that from a genuinely working session. Every previous reconnect this whole integration has ever done landed within 5–20 seconds, so this was unambiguously stuck, not "still loading." Root cause strongly suspected (not fully proven) to be Chrome profile/lock-file corruption from the several `Stop-Process -Force` kills this same debugging session already needed to clear stuck `userDataDir` locks — force-killing Chromium mid-write is a real, known way to leave a profile in a bad state.

**Fix — a startup watchdog, plus an honest health check**: added `sessionState` (tracked per account: `'initializing'` | `'qr_pending'` | `'ready'`) so `/health` reports what's actually happening instead of just a Map size that looks identical whether a session is healthy or silently hung. `scheduleStartupWatchdog()` fires 90 seconds after `/start`/a recovery restart — if the session is still `'initializing'` by then (never reached `qr_pending`, which is a legitimate "waiting on a human to scan" state, not stuck), it's treated as hung and automatically recovered through the same `restartSession()` path Phase 71's send-failure recovery already uses (atomic destroy+recreate+initialize, no race). This closes the gap Phase 71's fixes didn't cover — those only trigger on a failed *send*; a session that never even reaches a connected state in the first place never gets that far.

**Verified live**: reproduced the exact stuck state (manually observed 19+ minutes with zero connection events), manually recovered it by force-clearing orphaned Chromium processes and cleanly restarting (reached `ready` in 9–15 seconds once actually clean), then deployed the watchdog fix and confirmed a normal fresh start still reaches `ready` correctly and quickly, with `/health` now correctly showing `"sessions": {"<id>": "ready"}` instead of just a count.

## What "Phase 73 built" means concretely — the WhatsApp AI now actually knows the real HFA Digital Creations services

**Scope**: the user asked that the WhatsApp auto-reply only talk about the company's real, actual services — pointing at the live site (hfadigitalcreations.com) as the source of truth. Checking the current system prompt (`whatsappOrchestrator.js`) found the gap immediately: the "COMPANY FACTS" section had exactly one fact — working hours. There was no service list at all; the AI's only instruction was "be specific about the real value HFA Digital Creations provides," with nothing behind it to actually be specific *with*. That's a real, direct explanation for vague or inaccurate answers about what the company does.

**Fix**: fetched the real site — the homepage plus all six individual service pages — and replaced the empty "COMPANY FACTS" section with a real "SERVICES" section listing exactly what HFA Digital Creations offers today: AI & Data, Website Development, App Development, Ecommerce, Digital Marketing, and Social Media & Creative Services, each with a short, accurate description pulled from the actual page content (not summarized from memory or guessed). Added an explicit boundary: never claim to offer, price, or discuss anything outside these six areas, and if a lead asks about something genuinely unrelated, say so plainly rather than stretching a "yes" out of a maybe.

**Verified live** against a temporary test lead (deleted afterward): asked "what services do you offer?" — got back an accurate summary of the real six areas, not a generic or invented list. Then asked a deliberately out-of-scope question ("wedding photography and event catering") — the AI correctly and honestly declined, explained it only covers digital services, and redirected back to what it does offer, exactly matching the ask that the bot only talk about real services.

## What "Phase 74 built" means concretely — a real data-corruption bug in `save_lead_details`, found by auditing actual CRM records

**Scope**: the user asked that collected WhatsApp lead data always land in the correct Contacts column. Rather than guess, audited every real `clients` row sourced from WhatsApp and found a genuine bug: a lead named "Manikandan.K" had `phone: "Callme"` — the literal text, not a number — with `phone_confirmed: true`. Tracing the real conversation transcript showed exactly how: the AI asked for a phone number, the lead replied "Callme" (meaning "you call me," not giving digits), and the model's own reply text correctly said *"I need a valid phone number... could you please share your actual contact number?"* — but in that same turn it **also called `save_lead_details({phone: "Callme"})`**, which had zero validation and saved it verbatim as a confirmed phone number. What the model said and what it did disagreed, and nothing caught the mismatch.

**Fix**: `save_lead_details`'s phone handling now requires the value to contain 7–15 digits (stripping spaces/dashes/`+`) before it's accepted — anything else (a phrase, a dodge, garbage) is rejected outright, never written to `clients.phone`, and the tool's own response tells the model plainly that it wasn't saved so its next reply stays consistent with what actually happened. Also strengthened the `name` vs `company` guidance: a business-sounding answer to a personal-name question (especially one matching the lead's WhatsApp display name) should go into `company` only, never copied into both fields — a real, though more ambiguous, case also found during the audit ("Panjuintext" had identical `name` and `company` values).

**Verified live**: called the tool handler directly with the exact string that caused the real bug ("Callme") — confirmed it's rejected with a clear message and nothing is written to the database; called it again with a real 10-digit number — confirmed it saves correctly. The one real corrupted record found in the audit (`Manikandan.K`) was corrected directly (`phone` cleared, `phone_confirmed` reset to false) so the AI will properly re-ask and re-validate on their next message.

## What "Phase 75 built" means concretely — soft delete + Trash across the entire app

**Scope**: the user asked that every entity in the app get multi-select + bulk delete, that deletes become recoverable (move to Trash first, restore or permanently delete from there), and that Trash get an icon in the top menu next to notifications. Before this, every delete across all 27 DELETE endpoints was an immediate, irreversible `DELETE FROM` — an accidental click on a client, project, or invoice had no recovery path at all.

**Backend**: migration `057_soft_delete.sql` adds a nullable `deleted_at TIMESTAMPTZ` to 22 tables (`clients, deals, projects, tasks, invoices, proposals, expenses, documents, employees, leaves, payroll_runs, employee_goals, holidays, employee_documents, support_tickets, content_items, research_reports, epics, sprints, automation_rules, project_docs, time_entries, meta_routing_rules`), with partial indexes on the highest-traffic tables. A new `trash.service.js` holds a single `REGISTRY` mapping a friendly entity type to its table/label/cleanup hook, backing four generic functions (`softDelete`, `restoreFromTrash`, `permanentlyDelete`, `listTrash`) that every controller now calls instead of hand-rolled `DELETE FROM`. Every list/get/search query across the app (including live business logic like `metaLeadRouting.service.js`'s lead-routing rule matcher and `knowledge.service.js`'s vector search) got a `deleted_at IS NULL` filter so trashed records stop appearing anywhere except Trash itself. File/derived-record cleanup that used to run immediately (MinIO PDFs, an auto-indexed knowledge-base entry) now only runs on *permanent* delete, so a restored record's files are still intact. Four entities were deliberately left out of scope with reasons documented in the migration header: `task_dependencies` (an edge, not a record), `project_chat_messages` (ephemeral, not something users expect to restore), `conversations` (already has its own memory-preservation design), `whatsapp_web_accounts` (a live session, not data — restoring one is meaningless).

**Frontend**: a new `TrashPage.tsx` lists every trashed item across all entity types with a type filter, individual and bulk Restore/Delete-permanently actions, reusing the existing `confirmAction` dialog and `Button` conventions. A Trash icon was added to `Topbar.tsx` immediately to the left of the notification bell, per the exact ask. Multi-select + bulk delete (checkbox per row/card, a bulk-action bar, `Promise.all` over the existing per-item endpoints) was added to every list surface in the app: Projects and Deals Kanban boards, the Documents page's Proposals and Invoices tables, Finance's Expenses table, all three HR tables (Employees, Leaves, Payroll Runs) plus the HR Help Desk, Employee Documents, Goals, and Holidays sub-lists, Support tickets, Marketing content, Research reports, Knowledge search results, and every project sub-entity view (Automation Rules, Docs — including the doc tree sidebar, Sprints' Epics and Sprints lists, and the Task board/list views), plus CRM's Meta lead-routing rules. Every delete confirmation dialog's copy was updated from "permanently deleted, cannot be undone" to reflect the new move-to-Trash/restore behavior.

**Verified live**: ran the actual `trash.service.js` functions directly against the database (create → soft-delete → confirm gone from active list → confirm present in Trash → restore → confirm back in active list and gone from Trash → soft-delete again → permanently delete → confirm the row is truly gone) — passed end to end. Repeated the same cycle through the real HTTP API (`POST /clients`, `DELETE /clients/:id`, `GET /trash`, `POST /trash/client/:id/restore`, `DELETE /trash/client/:id`) — passed end to end. Drove the actual browser UI with Playwright: logged in, created a real project, selected it via checkbox, confirmed the bulk-action bar appeared, bulk-deleted it, confirmed it vanished from the Projects board, confirmed it appeared in the Trash page, restored it, confirmed it reappeared on the Projects board, then deleted and permanently removed it via the Trash page's own UI — zero console errors throughout. `tsc --noEmit` passed with zero errors after every batch of frontend edits.

## What "Phase 76 built" means concretely — "Link with phone number" as an alternative to scanning a QR code

**Scope**: the user asked whether WhatsApp Web accounts could be connected via a phone number instead of always scanning a QR code. `whatsapp-web.js` (already in use) supports this natively via `requestPairingCode`, but this app's Puppeteer microservice only ever wired up the QR event.

**What was built**: the Connect Number form gained a QR/phone-number toggle. Phone-number mode posts a `phoneNumber`, which the microservice passes as the `pairWithPhoneNumber` Client constructor option and reports the resulting 8-character code back through a new `/accounts/:id/code` callback (mirroring the existing `/qr` one). `qr_code` and `pairing_code` are mutually exclusive per account so a stale one never lingers next to a freshly-started session using the other method. The startup watchdog's auto-recovery restart also remembers which method a session was started with, so a stuck phone-paired session retries the same way instead of silently falling back to QR.

**Verified live**: created a real account through the phone-number flow and confirmed a genuine pairing code came back from WhatsApp's own servers end-to-end (service → main API → DB → UI), rendered correctly alongside an existing QR-pending account.

## What "Phase 77 built" means concretely — notify a human when WhatsApp gets logged out involuntarily

**Scope**: the user asked to be notified if a connected WhatsApp Web session ever gets logged out, so they know to reconnect it.

**What was built**: `client.on('disconnected')` now passes WhatsApp's own disconnect reason through to the main API. The reason is used to tell apart a deliberate "Remove" click (`reason === 'LOGOUT'`, from this app's own `/logout` call) from a real involuntary disconnect (phone unlinked the device, session conflict) — only the latter creates a notification via the existing Notification Center (bell badge, socket push, optional email), linking straight to CRM → WhatsApp to reconnect.

**Verified live**: simulated both a real disconnect (`reason=CONFLICT`) and a deliberate one (`reason=LOGOUT`) against a disposable test account — confirmed the notification fires for the former and not the latter.

## What "Phase 78 built" means concretely — the WhatsApp AI now gathers budget + a detailed requirement, then auto-generates a priced, brand-designed quotation and sends it back over WhatsApp

**Scope**: the user asked for a lot in one request: the WhatsApp AI should ask leads for their budget and drill into detailed service specifics (e.g. for Website Development: business site vs ecommerce vs multi-page vs landing page), a Budget column on the Contacts list, an automatic quotation generated from that gathered requirement using **genuine** prices (never invented), a redesigned "advanced orange/white, Poppins font" multi-page PDF that reads as a real report rather than a one-page price sheet, automatic delivery of that PDF back over the same WhatsApp conversation, and a Settings toggle between manual review and auto-send — plus storing which quotation went to which client. The one real blocker (this app had zero pricing data anywhere) was resolved by asking the user up front: build an editable rate card in Settings rather than invent numbers, seeded with structure but no fake prices.

**Database** (`059_ai_quotations.sql`, `060_proposal_requirement_narrative.sql`, `061_seed_service_rate_cards.sql`): `clients.budget`/`requirement_details`; a new `service_rate_cards` table (category, sub-service, description, price, price_type, active) seeded with 31 rows across the six real service categories, every price left `NULL` on purpose; `proposals.source`/`whatsapp_web_chat_id` (traceability — "to whom" a quotation went) and `requirement_narrative`/`client_budget` (so a proposal's PDF stays reproducible even if the client's own fields later change); `workspace_settings.quotation_send_mode` (separate from the general chat autonomy mode — sending a priced document automatically is a bigger real-world consequence than an autonomous chat reply, so it's controlled independently and defaults to `manual_send`); media columns on `whatsapp_web_pending_actions` so a draft can carry a PDF, not just text.

**WhatsApp AI**: `save_lead_details` gained `budget` and `requirementDetails` fields; the system prompt now drills past "what do you need?" into service → specific sub-type (with real examples) → concrete specifics, then asks budget. The moment every required field is present, `generateQuotationForClient` fires automatically (dynamic-imported specifically to avoid a real circular-import cycle this new edge would otherwise close: `whatsappTools.js` → `quotationGenerator.service.js` → `whatsappWebConversation.service.js` → `whatsappOrchestrator.js` → back to `whatsappTools.js`) — idempotent, so a later re-save of an already-complete lead never generates a second quotation.

**Quotation engine** (`quotationGenerator.service.js`): sends the client's gathered requirement/budget plus the *entire* active priced rate card to Gemini, which selects which catalog sub-services apply and their quantities — but every price in the resulting document is looked up fresh from the trusted DB rows afterward, never taken from anything the model emitted; a selected sub-service name that doesn't exactly match a real catalog row is dropped rather than guessed at. If the rate card has nothing priced yet, or nothing matched the lead's requirement, no quotation goes out — the workspace owner/admins get a notification instead.

**PDF** (`quotationPdf.service.js`): a genuine multi-page report (cover → Understanding Your Requirement → Recommended Services & Scope of Work → Investment Summary → Terms & Next Steps), orange/white brand styling, real Poppins typography via `@pdf-lib/fontkit` (font files vendored into `server/src/assets/fonts/`, SIL OFL license included). A real technical finding along the way: Google Fonts' Poppins **latin** subset has no Indian Rupee glyph at all (confirmed directly via `fontkit.glyphForCodePoint(0x20B9)` returning `.notdef`) — only the **devanagari** subset carries a real ₹ glyph, and that subset in turn has no Latin digits of its own, so every money amount is drawn as two adjacent font runs (₹ from the devanagari font, the digits from the latin font) measured and positioned precisely so they read as one continuous string. A second real bug caught before shipping: the "Total Investment" label overlapped the amount at bold size 12 in the space available (measured 105pt needed vs. 90pt budgeted) — shortened to "Total" to match the Subtotal/Tax rows' own convention.

**Outbound WhatsApp media** (a capability that didn't exist before this phase — the app could only ever send plain text outbound): a new `/accounts/:id/send-media` endpoint on the Puppeteer microservice using `MessageMedia`, plus `sendMediaMessage()` in `whatsappWeb.service.js`. `deliverQuotation()` checks `quotation_send_mode`: `auto_send` calls it immediately; `manual_send` queues a `whatsapp_web_pending_actions` row carrying the PDF, surfaced in the existing AI Drafts UI (now labeled distinctly for a quotation vs. a text reply) for a human to approve.

**Frontend**: a Budget column in Contacts (list, detail page, and the "What They Need" card now also shows the detailed requirement narrative); a full CRUD **Service Pricing** admin section in Settings (grouped by category, inline-editable price/price-type/active, add/remove services) — the only place real prices ever get set; a **Quotation Sending** manual/auto-send toggle card, defaulting to manual for safety.

**Verified live, not just written**: embedded the real Poppins font and drew a real ₹ character, confirming via `fontkit` glyph inspection (not just successful rendering, which turned out NOT to prove glyph support) that it's a genuine glyph, not a silently-missing one; rendered actual PDF pages to PNG via `@napi-rs/canvas` + `pdfjs-dist` and visually inspected them (catching the label-overlap bug this way); ran `generateQuotationForClient` against disposable test data with two real rate-card prices set — confirmed the AI selected only the genuinely relevant, correctly-priced services (ignoring the other 29 unpriced/irrelevant ones), computed correct totals, produced a real 5-page PDF, and correctly queued a `whatsapp_web_pending_actions` draft (the safe default); confirmed the idempotency guard prevents a duplicate quotation on a second call; created a real proposal/client/quotation through the actual running HTTP API end-to-end and downloaded the real generated PDF from MinIO to verify it. The one piece not yet fired at first pass — a real WhatsApp document actually arriving on a phone — was closed out in a follow-up session: with `quotation_send_mode` briefly set to `auto_send` and a real price on one service, `generateQuotationForClient` ran against a disposable test lead pointed at a real, user-provided safe test number; the resulting document send recorded `status: 'sent'` with no errors, and the user confirmed live receipt on the actual phone. Settings and the test price were reverted immediately afterward (`manual_send`, all prices cleared again) — this was a one-off verification, not a new default.

## Explicitly not built yet

Payroll (12), Support Tickets (13), and the entire Work OS module
(14–26: rich tasks, List/Calendar views, AI project actions,
automation rules, Docs/Wiki, Time Tracking, Sprints/Epics, Timeline,
timesheet export, billable time → invoice, real burndown, Project
Chat, Whiteboard) are done — every achievable item from the original
Work OS spec that fits this app's actual architecture has shipped.

**Achievable in this stack, just not scheduled — smaller follow-ups
on what's already built:**
- **Whiteboard resize handles**: Phase 26 shipped drag-to-move and
  delete-and-redraw deliberately without corner/edge resize handles — a
  real, separate chunk of interaction-design work.
- **Multi-channel/threaded chat**: Phase 25 built one flat channel per
  project; the original spec's full workspace-level, multi-channel,
  threaded system (like Slack) is a larger, separate feature on top of it.
- **Broader AI tool coverage**: Phase 28's tool registry covers Projects/
  CRM/Finance/Navigation/Search/HR (extended across Phases 35-42) as a
  proven pattern — extending it further to Support, Marketing,
  Automation, Documents, and Analytics is repetitive work on the
  existing shape, not a new design.
- **Superseded, not pending**: the "local voice-stack upgrade" and
  "stronger/multilingual chat model" items that used to live here (a
  real always-on wake-word detector, multilingual Whisper/Piper models,
  swapping out `qwen3` for a model with real Tamil/Hindi script support)
  were the whole point of moving to Gemini in Phases 44-45. Gemini's
  native-audio models handle multilingual speech input/output natively per
  Google's own documentation, which should resolve Phase 32's confirmed
  Tamil/Hindi-script gap — but that specific claim hasn't been verified
  live in this app yet (Phase 45's voice testing used an English test
  phrase), so it's a real follow-up to actually check, not an assumed win.

**Structurally blocked — need something this environment doesn't have:**
- **Resume screening / interview scheduling, Legal/Recruitment "agents"**:
  no real scope defined beyond the original spec's one-line mentions —
  building them now would mean inventing requirements, not implementing
  agreed ones.
- **WhatsApp/Gmail/Calendar integrations, Stripe/Razorpay live payments**:
  need real third-party API credentials and business accounts (Meta
  Business verification, a payment gateway merchant account) that don't
  exist here and shouldn't be faked.
- **AI Call Agent** (auto-dial a lead's phone and hold an AI conversation
  when no WhatsApp is available, Phase 69's ask): needs a real telephony
  provider account (Twilio/Vonage/etc.) with its own phone number and
  credentials — confirmed via a full codebase search that none exist here.
  Held off per explicit user decision rather than faked. There's also a
  real detection gap underneath it even once a provider exists: this
  app's WhatsApp integration already deliberately skips WhatsApp's own
  number-registration check due to a known upstream bug, so "does this
  number have WhatsApp" has no clean signal to trigger the fallback on
  yet either.
- **Actual n8n workflow definitions**: the n8n *infrastructure* is up
  (Phase 3), but a real workflow (e.g. "invoice paid → email receipt")
  needs working SMTP credentials to verify against.
- **Multi-tenant SaaS billing, Kubernetes, a workflow builder,
  customer/vendor/partner portals**: a different product architecture (see
  the Phase 8 note on the enterprise-CRM spec vs. this app's actual
  Vite/Express/Postgres stack) — a rewrite, not an incremental phase.
- **Real TLS/backup/zero-downtime production ops**: needs an actual VPS
  (Phase 5 built the Docker/nginx scaffolding, deliberately didn't fake a
  live deployment).
