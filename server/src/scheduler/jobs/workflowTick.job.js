import { registerJob } from '../index.js';
import { workflowTick } from '../../services/workflowEngine.service.js';

// Native workflows: resume runs parked on a "wait" step and start
// scheduled workflows that are due. Every minute; each tick re-reads
// what's due from the database, so a missed tick self-heals.
export function register() {
  registerJob('workflow tick', '* * * * *', workflowTick);
}
