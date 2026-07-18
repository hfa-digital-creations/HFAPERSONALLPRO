import { registerJob } from '../index.js';
import { runDailyExecutiveReport } from '../../services/executiveReport.service.js';

export function register() {
  // Same 5-minute cadence as follow-up-cadence — precision to the exact
  // configured minute isn't the point (the poll-and-compare-against-HH:mm
  // check in executiveReport.service.js is what actually gates timing),
  // just catching the target time within a few minutes of it passing.
  registerJob('daily-executive-report', '*/5 * * * *', runDailyExecutiveReport);
}
