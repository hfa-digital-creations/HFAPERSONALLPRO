import { registerJob } from '../index.js';
import { purgeExpiredTrash } from '../../services/trash.service.js';

export function register() {
  // Once a day is plenty — TRASH_RETENTION_DAYS is a 30-day window, not a
  // deadline anyone is racing against to the minute.
  registerJob('purge-expired-trash', '0 3 * * *', purgeExpiredTrash);
}
