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
