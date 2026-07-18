import { projectsTools } from './projects.tools.js';
import { crmTools } from './crm.tools.js';
import { financeTools } from './finance.tools.js';
import { navigationTools } from './navigation.tools.js';
import { searchTools } from './search.tools.js';
import { hrTools } from './hr.tools.js';
import { metaTools } from './meta.tools.js';

const ALL_TOOLS = [...projectsTools, ...crmTools, ...financeTools, ...navigationTools, ...searchTools, ...hrTools, ...metaTools];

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
