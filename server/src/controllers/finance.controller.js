import { z } from 'zod';
import { query } from '../config/db.js';
import { fireAutomationEvent } from '../services/automationEvents.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

const expenseSchema = z.object({
  category: z.enum(['salary', 'software', 'marketing', 'rent', 'equipment', 'travel', 'other']).default('other'),
  description: z.string().min(1).max(200),
  amount: z.number().positive(),
  spentOn: z.string().optional(),
});

export const listExpenses = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM expenses WHERE deleted_at IS NULL ORDER BY spent_on DESC, created_at DESC');
  res.json({ expenses: rows });
});

export const createExpense = asyncHandler(async (req, res) => {
  const body = expenseSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO expenses (category, description, amount, spent_on, created_by)
     VALUES ($1, $2, $3, COALESCE($4, CURRENT_DATE), $5) RETURNING *`,
    [body.category, body.description, body.amount, body.spentOn || null, req.user.id]
  );
  fireAutomationEvent('expense.created', {
    expenseId: rows[0].id,
    category: rows[0].category,
    amount: rows[0].amount,
  }).catch((err) => console.error('[automation-events] expense.created failed:', err.message));
  res.status(201).json({ expense: rows[0] });
});

export const deleteExpense = asyncHandler(async (req, res) => {
  const deleted = await softDelete('expense', req.params.id);
  if (!deleted) throw new ApiError(404, 'Expense not found');
  res.status(204).send();
});

export const financeSummary = asyncHandler(async (req, res) => {
  // Scoped to the caller's organization: payments through their invoice or
  // client, expenses through the user who recorded them. (This used to sum
  // every payment in the database, mixing organizations and orphaned demo
  // payments into one "Revenue".) A super admin with no organization picked
  // keeps the unscoped, platform-wide view.
  const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
  const orgId = getEffectiveOrganizationId(req);
  const p = orgId ? [orgId] : [];
  const payScope = orgId
    ? `AND COALESCE(i.organization_id, c.organization_id) = $1 AND (i.id IS NULL OR i.deleted_at IS NULL)`
    : '';
  const expScope = orgId ? 'AND e.organization_id = $1' : ''; // expenses carry their own organization (migration 100)
  const PAY = `FROM payments p LEFT JOIN invoices i ON i.id = p.invoice_id LEFT JOIN clients c ON c.id = p.client_id WHERE p.status = 'paid' ${payScope}`;
  const [revenueRows, expenseRows, monthlyRevenue, monthlyExpenses, byCategory] = await Promise.all([
    query(`SELECT COALESCE(SUM(p.amount), 0) AS total ${PAY}`, p),
    query(`SELECT COALESCE(SUM(e.amount), 0) AS total FROM expenses e WHERE e.deleted_at IS NULL ${expScope}`, p),
    query(
      `SELECT to_char(date_trunc('month', p.paid_at), 'YYYY-MM') AS month, SUM(p.amount) AS total
       ${PAY} AND p.paid_at IS NOT NULL GROUP BY 1 ORDER BY 1 DESC LIMIT 6`,
      p
    ),
    query(
      `SELECT to_char(date_trunc('month', e.spent_on), 'YYYY-MM') AS month, SUM(e.amount) AS total
       FROM expenses e WHERE e.deleted_at IS NULL ${expScope} GROUP BY 1 ORDER BY 1 DESC LIMIT 6`,
      p
    ),
    query(`SELECT e.category, COALESCE(SUM(e.amount), 0) AS total FROM expenses e WHERE e.deleted_at IS NULL ${expScope} GROUP BY e.category ORDER BY total DESC`, p),
  ]);

  const revenue = Number(revenueRows.rows[0].total);
  const expenses = Number(expenseRows.rows[0].total);

  res.json({
    revenue,
    expenses,
    profit: revenue - expenses,
    monthlyRevenue: monthlyRevenue.rows.reverse(),
    monthlyExpenses: monthlyExpenses.rows.reverse(),
    expensesByCategory: byCategory.rows,
  });
});
