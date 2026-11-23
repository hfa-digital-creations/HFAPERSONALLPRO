import { registerJob } from '../index.js';
import { aiCompanyTick } from '../../services/aiCompany/runtime.js';

// The AI company's heartbeat: the CEO's clock (morning plan, evening
// review, weekly review) and the task queue every AI employee works from.
// Every minute; state lives in the database so a missed tick self-heals.
export function register() {
  registerJob('ai company tick', '* * * * *', aiCompanyTick);
}
