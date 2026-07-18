import { qualificationAgent } from './qualificationAgent.js';
import { conversationAgent } from './conversationAgent.js';
import { followUpAgent } from './followUpAgent.js';
import { reportingAgent } from './reportingAgent.js';

// The "multi-agent architecture" the original spec asked for, made real
// and inspectable rather than aspirational: four named, documented
// configurations of the one Gemini provider this app already calls
// (server/src/ai-engine/index.js#getAiProvider) — not four separate
// runtimes, models, or execution engines. Each entry points at the exact
// function that does the work, so this registry can never drift from
// what's actually running the way a purely descriptive doc could.
// There is no "orchestrator agent" here on top of these four — the
// closest existing thing, the CEO chat's own orchestrator.js, is a
// distinct, pre-existing system (Phase 28) serving the business owner's
// own chat/voice sessions, not this WhatsApp lead-conversion pipeline.
export const AGENTS = [qualificationAgent, conversationAgent, followUpAgent, reportingAgent];

export function getAgent(key) {
  return AGENTS.find((a) => a.key === key) || null;
}
