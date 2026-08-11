import { Router } from 'express';
import { listExpenses, createExpense, deleteExpense, financeSummary } from '../controllers/finance.controller.js';
import { requireAuth, requireFeature } from '../middleware/auth.js';

export const financeRouter = Router();

financeRouter.use(requireAuth);
// /summary is deliberately ungated — the Analytics page reads it too, and
// Analytics has no feature key of its own to gate against (see routes/index.js's
// comment on shared routers). The expense endpoints are Finance-only, so a
// user with Finance disabled is still blocked from creating/reading/deleting
// expenses even though the summary read stays reachable.
financeRouter.get('/summary', financeSummary);
financeRouter.get('/expenses', requireFeature('finance'), listExpenses);
financeRouter.post('/expenses', requireFeature('finance'), createExpense);
financeRouter.delete('/expenses/:id', requireFeature('finance'), deleteExpense);
