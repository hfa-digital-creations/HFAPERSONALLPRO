import { Router } from 'express';
import { listExpenses, createExpense, deleteExpense, financeSummary } from '../controllers/finance.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const financeRouter = Router();

financeRouter.use(requireAuth);
financeRouter.get('/summary', financeSummary);
financeRouter.get('/expenses', listExpenses);
financeRouter.post('/expenses', createExpense);
financeRouter.delete('/expenses/:id', deleteExpense);
