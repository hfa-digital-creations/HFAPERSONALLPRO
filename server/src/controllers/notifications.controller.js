import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const listNotifications = asyncHandler(async (req, res) => {
  const [listResult, unreadResult] = await Promise.all([
    query(
      `SELECT id, title, body, link, is_read, created_at FROM notifications
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30`,
      [req.user.id]
    ),
    query(`SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND is_read = false`, [req.user.id]),
  ]);
  res.json({ notifications: listResult.rows, unreadCount: unreadResult.rows[0].count });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE notifications SET is_read = true WHERE id = $1 AND user_id = $2
     RETURNING id, title, body, link, is_read, created_at`,
    [req.params.id, req.user.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Notification not found');
  res.json({ notification: rows[0] });
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  const { rowCount } = await query(`UPDATE notifications SET is_read = true WHERE user_id = $1 AND is_read = false`, [
    req.user.id,
  ]);
  res.json({ updated: rowCount });
});
