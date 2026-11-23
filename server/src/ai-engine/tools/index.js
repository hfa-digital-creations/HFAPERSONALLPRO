import { projectsTools } from './projects.tools.js';
import { crmTools } from './crm.tools.js';
import { financeTools } from './finance.tools.js';
import { navigationTools } from './navigation.tools.js';
import { searchTools } from './search.tools.js';
import { hrTools } from './hr.tools.js';
import { metaTools } from './meta.tools.js';
import { growthTools } from './growth.tools.js';
import { memoryTools } from './memory.tools.js';
import { crudTools } from './crud.tools.js';
import { metaAgentTools } from './metaAgent.tools.js';
import { codeFixTools } from './codeFix.tools.js';
import { aiCompanyTools } from './aiCompany.tools.js';

// Policy: the AI assistant (chat and voice) can create, edit and update,
// but it can NEVER delete business data — deleting is manual-only, from the
// app's own pages. Any tool that deletes/removes/archives records is kept
// out of the assistant's registry entirely (not just confirmation-gated),
// so no prompt or misheard voice command can reach it.
// (forget_about_user is allowed: it only clears the user's own assistant
// memory, at their request — not business data.)
const DELETE_TOOL = /^(delete|remove|archive|purge|destroy)_/;
const ASSISTANT_BLOCKED = new Set(['delete_task']);

const ALL_TOOLS = [
  ...projectsTools,
  ...crmTools,
  ...financeTools,
  ...navigationTools,
  ...searchTools,
  ...hrTools,
  ...metaTools,
  ...growthTools,
  ...memoryTools,
  ...crudTools,
  ...metaAgentTools,
  ...codeFixTools,
  ...aiCompanyTools,
].filter((t) => !ASSISTANT_BLOCKED.has(t.name) && !DELETE_TOOL.test(t.name));

const TOOLS_BY_NAME = new Map(ALL_TOOLS.map((t) => [t.name, t]));

// Sanity-checked once at import time rather than per-request: every
// destructive tool must define a read-only summarize() so the orchestrator
// always has a confirmation message before it ever touches handler().
for (const tool of ALL_TOOLS) {
  if (tool.destructive && typeof tool.summarize !== 'function') {
    throw new Error(`Tool "${tool.name}" is destructive but has no summarize() — cannot build a confirmation message.`);
  }
}

export function getAllTools() {
  return ALL_TOOLS;
}

export function getToolHandler(name) {
  return TOOLS_BY_NAME.get(name);
}

// OpenAI/Ollama-style `tools` param shape — gemini.provider.js translates
// this internally into Gemini's functionDeclarations shape.
export function getToolDefinitionsForProvider() {
  return ALL_TOOLS.map((t) => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }));
}
