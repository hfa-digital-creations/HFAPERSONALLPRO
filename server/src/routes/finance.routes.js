import { Router } from 'express';
import { listExpenses, createExpense, deleteExpense, financeSummary } from '../controllers/finance.controller.js';
import { requireAuth, requireFeature, requireRole } from '../middleware/auth.js';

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

// AI Finance Manager: live calculated numbers, alerts, CFO reports; run it now.
financeRouter.get('/ai', requireFeature('finance'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const orgId = getEffectiveOrganizationId(req);
    if (!orgId) return res.status(400).json({ error: 'Pick an organization first.' });
    const { financeOverview } = await import('../services/aiCompany/agents/finance.js');
    res.json(await financeOverview(orgId));
  } catch (err) {
    next(err);
  }
});
financeRouter.post('/ai/run', requireFeature('finance'), requireRole('super_admin', 'owner', 'admin'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const { runNow } = await import('../services/aiCompany/company.service.js');
    const kind = ['weekly', 'monthly'].includes(req.body?.kind) ? req.body.kind : null;
    const task = await runNow(getEffectiveOrganizationId(req), kind ? { agent: 'finance', type: 'finance_report', input: { kind } } : { agent: 'finance', type: 'finance_daily' });
    res.status(201).json({ task });
  } catch (err) {
    next(err);
  }
});
