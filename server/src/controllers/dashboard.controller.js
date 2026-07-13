import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getDashboardSummary = asyncHandler(async (req, res) => {
  const [revenue, pendingPayments, todaysMeetings, activeProjects, notifications] = await Promise.all([
    query(`SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'paid'`),
    query(`SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS count FROM payments WHERE status = 'pending'`),
    query(`SELECT COUNT(*) AS count FROM meetings WHERE scheduled_at::date = CURRENT_DATE`),
    query(`SELECT COUNT(*) AS count FROM projects WHERE status = 'active'`),
    query(
      `SELECT id, title, body, is_read, created_at FROM notifications
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
      [req.user.id]
    ),
  ]);

  res.json({
    revenue: Number(revenue.rows[0].total),
    pendingPayments: {
      total: Number(pendingPayments.rows[0].total),
      count: Number(pendingPayments.rows[0].count),
    },
    todaysMeetings: Number(todaysMeetings.rows[0].count),
    activeProjects: Number(activeProjects.rows[0].count),
    notifications: notifications.rows,
  });
});
