import { registerJob } from '../index.js';
import { runDueFollowUps } from '../../services/followUpCadence.service.js';

export function register() {
  registerJob('follow-up-cadence', '*/5 * * * *', runDueFollowUps);
}
