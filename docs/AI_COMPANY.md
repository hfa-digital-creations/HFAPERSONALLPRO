# AI Company — an agency run by an AI CEO and AI employees

Status: built, tested end to end, **LIVE since 23 Nov 2026**.

The first live CEO morning plan is on **24 Nov 2026 at 08:30 IST**. The 23 Nov morning and weekly cycles ran in dry-run during testing.

Open it from the sidebar: **AI Company** (admins only).

## How it works

```
Every minute (scheduler "ai company tick")
  ├─ CEO clock (India time)
  │    08:30 daily_cycle    → reads the whole business, writes the brief, assigns tasks
  │    19:00 evening_review → summarises what got done
  │    Monday weekly_review → week's results + plan
  └─ Task queue (agent_tasks): up to 3 tasks run at once, 3 attempts with back-off
       failure → recorded in Settings → System health → AI Engineer can fix it
```

The owner gets every brief in three ways:
- an in-app notification;
- a WhatsApp message, if a number is set in Settings;
- spoken aloud, if a voice session is open.

| AI employee | Task(s) | What it does on its own | Hard limits |
|---|---|---|---|
| AI CEO | daily_cycle, evening_review, weekly_review | Reads leads, clients, invoices, content, ads, errors; sets 3 goals; assigns work; lists what only the owner can do | — |
| AI Sales Executive | nurture_leads | WhatsApp follow-up (Tanglish) to leads quiet ≥ 3 days; after 7 days adds an AI sales-call link (only when the app has a public URL) | max 2 messages / client / day |
| AI Account Manager | onboard_clients, weekly_reports | For new active clients: creates a brand kit and sends a welcome message, then hands the client to the Strategist. On Mondays: a weekly update to each client, built only from real numbers | same message cap |
| AI Strategist | client_strategy, agency_content_plan | Researched 30-day marketing plan for each new client; keeps the agency's own content calendar filled | — |
| AI Content Creator & QA | publish_today | For each post due: writes the caption, designs the poster, runs a QA/brand/Meta-policy check, then publishes to Instagram | max 2 posts / day; client posts are prepared, never posted to the agency account |
| AI Ads Manager | optimize_ads | Leaves ads alone under ₹300 spend. Pauses campaigns with no results. Raises the budget of good ads by at most 20%/day, up to ₹2,000/day per ad set; anything higher goes to **Approvals**. Never adds money | all limits are editable |
| AI Accountant | chase_invoices | Polite WhatsApp reminder for overdue invoices, with the payment link | once every 3 days per invoice |
| AI Engineer | check_errors | Has Claude Code fix the top app error (backup, checks, auto-rollback, Undo) | 3 fixes / day, development only |
| AI Video Editor | edit_reel | Raw upload (Video studio tab) → 9:16 reel, English captions from Tamil/English speech, branded end card, caption, scheduled for publishing | ≤ 3 min video |

## Safety rules

- **Master switch** and **Dry run** are in AI Company → Settings. In dry run the AI drafts everything but sends, posts and spends nothing.
- Anything above a limit goes to **Approvals**; nothing happens until you approve it.
- The AI never deletes anything, never adds ad funds and never changes prices or invoices.
- Every action is recorded on the Tasks tab, with its full output.
- Voice/chat: "AI company status", "run the CEO now", "any approvals?", "approve number 1", "switch to dry run". Approving and switching mode always ask for confirmation.

## Files

- **Database:** `server/src/db/migrations/095_ai_company.sql` (agent_tasks, ai_approvals, ai_company_settings, ceo_briefs, clients.brand_kit/onboarded_at, content_items media/QA/publish columns)
- **Engine:** `server/src/services/aiCompany/runtime.js` (queue + CEO clock), `settings.js` (limits), `helpers.js` (AI, WhatsApp with caps, approvals, QA), `company.service.js` (API logic)
- **Agents:** `server/src/services/aiCompany/agents/*.js`
- **Instagram:** `server/src/services/instagramPublish.service.js` (container → processed → publish) and `server/src/services/publicMedia.service.js` (signed public links that expire after 2 hours; Instagram reads them via ngrok)
- **API:** `server/src/routes/aiCompany.routes.js` → `/api/ai-company/*` (overview, tasks, retry, briefs, approvals, settings, run, video, media, content)
- **Scheduler:** `server/src/scheduler/jobs/aiCompanyTick.job.js`
- **Voice tools:** `server/src/ai-engine/tools/aiCompany.tools.js`; the navigation page `ai_company` with tabs
- **UI:** `client/src/pages/AiCompanyPage.tsx` (Overview, Tasks, Approvals, CEO briefs, Content, Video studio, Settings)
- **Gemini:** `transcribeToSrt` in `gemini.provider.js` (reel captions)
- **Meta scopes added:** `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`

## What only the owner must do

1. **Add funds to the Meta ad account**. It shows ₹0 balance and has reached its spend limit, so ads are not delivering. Use CRM → Meta Ads → Campaign Manager → Billing.
2. **Reconnect Meta once** (CRM → Meta Ads → Connect) to grant the three new publishing permissions. Instagram publishing already worked in testing, but reconnecting keeps it reliable.
3. **Keep the server and ngrok running** (`npm run dev` + `npm run tunnel`). The AI only works while the server is on, and Instagram fetches media through the ngrok address.
4. **Set your WhatsApp number** in AI Company → Settings to get the CEO brief on WhatsApp.
5. **Keep WhatsApp Web connected** (CRM → WhatsApp). All client messages go through it.
6. **Restore or add clients**. All current CRM clients are in Trash, so the sales, onboarding and invoice agents have nobody to work on yet.
7. Things that stay human: physical shoots, signing contracts, GST/legal filings, adding money, and final calls on anything in Approvals.
8. **Before deploying to a real server:**
   - set `CLIENT_URL` and `PUBLIC_BASE_URL` to the public domain, so AI call links and media links work without ngrok;
   - code auto-fix switches itself off in production.

## Running costs (approximate)

- **Gemini:** a few hundred calls/day at most. This is usually within the free or low tier; heavy days may hit "high demand" errors, which the agents retry automatically.
- **Claude Code fixes:** about $0.10–0.30 per fix, at most 3 per day.
- **Meta ads:** only what you fund.
