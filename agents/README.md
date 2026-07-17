# Agents

Three agents exist today, all implemented as plain service modules under
`server/src/services/` (not a separate agent framework/process — that's
deliberately deferred until there's a real need for one):

- **CEO Agent** (`server/src/ai-engine`): the general chat agent behind
  `/api/ai/chat`, plus a regex-based action router
  (`server/src/ai-engine/actions.js`) that intercepts specific phrasings
  ("Create quotation for X.", "Generate an Instagram post about X.") and
  executes them directly instead of just talking about them.
- **Marketing Agent** (`server/src/services/marketing.service.js`):
  generates structured social content (hook/caption/hashtags/posting time)
  via the same AI provider interface.
- **Research Agent** (`server/src/services/research.service.js`): live web
  search + cited summary, gated behind an optional `TAVILY_API_KEY` so it
  never fabricates results when no key is set.

All three run inline in the API process behind the shared provider
interface in `server/src/ai-engine/index.js` (`stub` or `gemini`).

As later phases land, more specialized agents (Sales, Developer, Finance,
HR, Social, Meeting, Automation…) will be added the same way, sharing the
same PostgreSQL + pgvector memory. See `docs/ROADMAP.md` for what's built
vs. planned — there's no separate proposal doc in this repo, the original
spec lives in the conversation history that produced it.
