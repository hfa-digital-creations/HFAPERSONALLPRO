# Agents

Phase 1 ships a single agent — the **CEO Agent** — implemented in
`server/src/ai-engine`. It runs inline in the API process behind a provider
interface (`stub` today, `ollama` once a local model is running).

As later phases land, specialized agents (Sales, Marketing, Developer,
Finance, HR, Research, Social, Meeting, Automation…) will be added here as
independent modules that share the same PostgreSQL + pgvector memory the CEO
Agent already writes to, following the plan in the project proposal
(`docs/PROPOSAL.md`).

Each agent should expose the same shape so the orchestrator can route to it:

```js
{
  name: string,
  systemPrompt: string,
  async handle({ userId, conversationId, message, history }) -> { content }
}
```
