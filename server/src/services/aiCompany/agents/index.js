import { ceo } from './ceo.js';
import { sales } from './sales.js';
import { accountManager } from './accountManager.js';
import { strategist } from './strategist.js';
import { content } from './content.js';
import { ads } from './ads.js';
import { accountant } from './accountant.js';
import { engineer } from './engineer.js';
import { video } from './video.js';
import { leadGen } from './leadGen.js';
import { qualifier } from './qualifier.js';
import { finance } from './finance.js';
import { projectManager } from './projectManager.js';
import { marketing } from './marketing.js';
import { crm } from './crm.js';
import { automation } from './automation.js';

/** The AI company's org chart. Keys are the `agent` values stored on agent_tasks. */
export const AGENTS = {
  ceo,
  crm,
  lead_gen: leadGen,
  qualifier,
  sales,
  account_manager: accountManager,
  marketing,
  strategist,
  content,
  ads,
  finance,
  project_manager: projectManager,
  accountant,
  automation,
  engineer,
  video,
};

export function agentDirectory() {
  return Object.entries(AGENTS).map(([key, a]) => ({ key, name: a.name, role: a.role, tasks: Object.keys(a.tasks) }));
}
