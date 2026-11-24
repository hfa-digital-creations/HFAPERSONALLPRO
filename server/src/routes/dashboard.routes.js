import { Router } from 'express';
import { getDashboardSummary, getOrgDashboard, getMyDashboard } from '../controllers/dashboard.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);
// Company-wide revenue/finance view — now that admin/employee accounts
// scoped to individual organizations exist, this can no longer stay open
// to every authenticated user the way it always has (a cross-org leak).
// Restricted to super_admin/owner, the two roles this data has always
// actually been meaningful for.
dashboardRouter.get('/summary', requireRole('super_admin', 'owner'), getDashboardSummary);
dashboardRouter.get('/org-summary', requireRole('super_admin', 'owner', 'admin'), getOrgDashboard);
dashboardRouter.get('/my-summary', getMyDashboard);
// Live command-centre dashboard (admins): finance, CRM, projects, marketing, ads, AI company — all calculated now.
dashboardRouter.get('/live', requireRole('super_admin', 'owner', 'admin'), async (req, res, next) => {
  try {
    const { getEffectiveOrganizationId } = await import('../services/permissions.service.js');
    const orgId = getEffectiveOrganizationId(req);
    if (!orgId) return res.status(400).json({ error: 'Pick an organization first (View as Organization).' });
    const { liveDashboard } = await import('../services/liveDashboard.service.js');
    res.json(await liveDashboard(orgId));
  } catch (err) {
    next(err);
  }
});
