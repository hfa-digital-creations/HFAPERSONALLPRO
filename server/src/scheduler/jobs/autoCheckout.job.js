import { registerJob } from '../index.js';
import { runAutoCheckout } from '../../services/attendance.service.js';

export function register() {
  // Every 15 minutes — tight enough that an employee is auto-checked-out
  // close to their actual shift end (unlike expire-trials' hourly cadence,
  // a stale "still checked in 3 hours after shift end" attendance record
  // is the kind of thing an admin would actually notice and question).
  registerJob('auto-checkout', '*/15 * * * *', async () => {
    const count = await runAutoCheckout();
    if (count > 0) return `${count} employee(s) auto-checked-out at their shift's end time`;
  });
}
