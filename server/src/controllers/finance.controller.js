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
  const [revenueRows, expenseRows, monthlyRevenue, monthlyExpenses, byCategory] = await Promise.all([
    query(`SELECT COALESCE(SUM(amount), 0) AS total FROM payments WHERE status = 'paid'`),
    query(`SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE deleted_at IS NULL`),
    query(`
      SELECT to_char(date_trunc('month', paid_at), 'YYYY-MM') AS month, SUM(amount) AS total
      FROM payments WHERE status = 'paid' AND paid_at IS NOT NULL
      GROUP BY 1 ORDER BY 1 DESC LIMIT 6
    `),
    query(`
      SELECT to_char(date_trunc('month', spent_on), 'YYYY-MM') AS month, SUM(amount) AS total
      FROM expenses WHERE deleted_at IS NULL GROUP BY 1 ORDER BY 1 DESC LIMIT 6
    `),
    query(`SELECT category, COALESCE(SUM(amount), 0) AS total FROM expenses WHERE deleted_at IS NULL GROUP BY category ORDER BY total DESC`),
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
