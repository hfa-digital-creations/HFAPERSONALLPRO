import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

export const listTickets = asyncHandler(async (req, res) => {
  const conditions = [];
  const params = [];
  if (req.query.status) {
    params.push(req.query.status);
    conditions.push(`t.status = $${params.length}`);
  }
  if (req.query.category) {
    params.push(req.query.category);
    conditions.push(`t.category = $${params.length}`);
  }
  const whereClause = conditions.length ? `AND ${conditions.join(' AND ')}` : '';

  const { rows } = await query(
    `SELECT t.*, c.name AS client_name, u.name AS assigned_to_name, e.name AS employee_name,
            (SELECT COUNT(*)::int FROM ticket_comments WHERE ticket_id = t.id) AS comment_count
     FROM support_tickets t
     LEFT JOIN clients c ON c.id = t.client_id
     LEFT JOIN users u ON u.id = t.assigned_to
     LEFT JOIN employees e ON e.id = t.employee_id
     WHERE t.deleted_at IS NULL ${whereClause}
     ORDER BY
       CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
       t.created_at DESC`,
    params
  );
  res.json({ tickets: rows });
});

export const getTicket = asyncHandler(async (req, res) => {
  const { rows: ticketRows } = await query(
    `SELECT t.*, c.name AS client_name, u.name AS assigned_to_name, e.name AS employee_name
     FROM support_tickets t
     LEFT JOIN clients c ON c.id = t.client_id
     LEFT JOIN users u ON u.id = t.assigned_to
     LEFT JOIN employees e ON e.id = t.employee_id
     WHERE t.id = $1 AND t.deleted_at IS NULL`,
    [req.params.id]
  );
  const ticket = ticketRows[0];
  if (!ticket) throw new ApiError(404, 'Ticket not found');

  const { rows: comments } = await query(
    `SELECT tc.*, u.name AS author_name FROM ticket_comments tc
     LEFT JOIN users u ON u.id = tc.author_id
     WHERE tc.ticket_id = $1 ORDER BY tc.created_at ASC`,
    [req.params.id]
  );

  res.json({ ticket, comments });
});

const ticketSchema = z.object({
  clientId: z.string().uuid().optional().nullable(),
  employeeId: z.string().uuid().optional().nullable(),
  category: z.enum(['general', 'hr_policy', 'hr_it', 'hr_payroll', 'hr_asset', 'hr_complaint']).optional().default('general'),
  subject: z.string().min(1).max(200),
  description: z.string().optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional().default('medium'),
  assignedTo: z.string().uuid().optional().nullable(),
});

export const createTicket = asyncHandler(async (req, res) => {
  const body = ticketSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO support_tickets (client_id, employee_id, category, subject, description, priority, assigned_to, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [
      body.clientId || null,
      body.employeeId || null,
      body.category,
      body.subject,
      body.description || null,
      body.priority,
      body.assignedTo || null,
      req.user.id,
    ]
  );
  res.status(201).json({ ticket: rows[0] });
});

const ticketUpdateSchema = z.object({
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
  assignedTo: z.string().uuid().optional().nullable(),
});
const UPDATE_COLUMN_MAP = { status: 'status', priority: 'priority', assignedTo: 'assigned_to' };

export const updateTicket = asyncHandler(async (req, res) => {
  const body = ticketUpdateSchema.parse(req.body);
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const { rows: beforeRows } = await query('SELECT status FROM support_tickets WHERE id = $1', [req.params.id]);
  if (!beforeRows[0]) throw new ApiError(404, 'Ticket not found');
  const previousStatus = beforeRows[0].status;

  const setClause = fields.map((f, i) => `${UPDATE_COLUMN_MAP[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);
  // resolved_at is stamped here, not client-settable — set the moment a
  // ticket first transitions INTO 'resolved' (spec: "resolution
  // tracking"), and cleared if it's ever reopened, matching the meaning
  // of the column (when it was last actually resolved, not a permanent
  // historical marker once true).
  const resolvedAtClause =
    fields.includes('status') && body.status === 'resolved'
      ? `, resolved_at = now()`
      : fields.includes('status') && body.status !== 'resolved'
      ? `, resolved_at = NULL`
      : '';

  const { rows } = await query(
    `UPDATE support_tickets SET ${setClause}, updated_at = now()${resolvedAtClause} WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  const ticket = rows[0];

  if (fields.includes('status') && ticket.status !== previousStatus) {
    query('INSERT INTO ticket_status_history (ticket_id, from_status, to_status, changed_by) VALUES ($1, $2, $3, $4)', [
      ticket.id,
      previousStatus,
      ticket.status,
      req.user.id,
    ]).catch((err) => console.error('[support] failed to log ticket status history:', err.message));
  }

  res.json({ ticket });
});

export const getTicketHistory = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT h.*, u.name AS changed_by_name FROM ticket_status_history h
     LEFT JOIN users u ON u.id = h.changed_by
     WHERE h.ticket_id = $1 ORDER BY h.changed_at ASC`,
    [req.params.id]
  );
  res.json({ history: rows });
});

// Support reporting (spec section 8) — counts by status/priority, open
// tickets by assignee, and average resolution time for tickets actually
// resolved (resolved_at IS NOT NULL) — never counts a still-open ticket
// toward the average, which would understate real resolution time.
export const getReport = asyncHandler(async (req, res) => {
  const [byStatus, byPriority, byAssignee, avgResolution] = await Promise.all([
    query(`SELECT status, COUNT(*)::int AS count FROM support_tickets WHERE deleted_at IS NULL GROUP BY status`),
    query(`SELECT priority, COUNT(*)::int AS count FROM support_tickets WHERE deleted_at IS NULL GROUP BY priority`),
    query(
      `SELECT u.id, u.name, COUNT(*)::int AS open_count FROM support_tickets t
       JOIN users u ON u.id = t.assigned_to
       WHERE t.deleted_at IS NULL AND t.status NOT IN ('resolved', 'closed')
       GROUP BY u.id, u.name ORDER BY open_count DESC`
    ),
    query(
      `SELECT AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600)::float AS avg_hours
       FROM support_tickets WHERE deleted_at IS NULL AND resolved_at IS NOT NULL`
    ),
  ]);
  res.json({
    byStatus: byStatus.rows,
    byPriority: byPriority.rows,
    byAssignee: byAssignee.rows,
    avgResolutionHours: avgResolution.rows[0]?.avg_hours ?? null,
  });
});

export const deleteTicket = asyncHandler(async (req, res) => {
  const deleted = await softDelete('support_ticket', req.params.id);
  if (!deleted) throw new ApiError(404, 'Ticket not found');
  res.status(204).send();
});

export const addComment = asyncHandler(async (req, res) => {
  const { body } = z.object({ body: z.string().min(1) }).parse(req.body);

  const { rows: ticketRows } = await query('SELECT id FROM support_tickets WHERE id = $1', [req.params.id]);
  if (!ticketRows[0]) throw new ApiError(404, 'Ticket not found');

  const { rows } = await query(
    `INSERT INTO ticket_comments (ticket_id, author_id, body) VALUES ($1, $2, $3) RETURNING *`,
    [req.params.id, req.user.id, body]
  );
  await query('UPDATE support_tickets SET updated_at = now() WHERE id = $1', [req.params.id]);

  res.status(201).json({ comment: rows[0] });
});
