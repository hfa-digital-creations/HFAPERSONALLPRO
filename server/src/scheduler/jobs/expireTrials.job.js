import { registerJob } from '../index.js';
import { expireLapsedTrials } from '../../services/subscriptions.service.js';

export function register() {
  // Hourly is plenty — a trial lapsing a few minutes late never matters,
  // same reasoning as purgeExpiredTrash's once-a-day cadence for a
  // 30-day window, just tighter here since a 14-day trial window is
  // shorter and someone might reasonably check status same-day.
  registerJob('expire-trials', '0 * * * *', async () => {
    const expired = await expireLapsedTrials();
    if (expired.length > 0) return `${expired.length} organization(s) moved to cancelled: ${expired.map((o) => o.name).join(', ')}`;
  });
}
