import { ceo } from './ceo.js';
import { sales } from './sales.js';
import { accountManager } from './accountManager.js';
import { strategist } from './strategist.js';
import { content } from './content.js';
import { ads } from './ads.js';
import { accountant } from './accountant.js';
import { engineer } from './engineer.js';
import { video } from './video.js';

/** The AI company's org chart. Keys are the `agent` values stored on agent_tasks. */
export const AGENTS = {
  ceo,
  sales,
  account_manager: accountManager,
  strategist,
  content,
  ads,
  accountant,
  engineer,
  video,
};

export function agentDirectory() {
  return Object.entries(AGENTS).map(([key, a]) => ({ key, name: a.name, role: a.role, tasks: Object.keys(a.tasks) }));
}
