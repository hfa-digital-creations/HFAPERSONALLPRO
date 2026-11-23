import { Router } from 'express';
import { getPlans, getPlanById, createPlanHandler, updatePlanHandler, deletePlanHandler } from '../controllers/plans.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const plansRouter = Router();

plansRouter.use(requireAuth);

// Reading the catalog is open to any authenticated user — an org's own
// admin needs to see plan names/prices/features to self-subscribe (see
// organizations.controller.js#createSubscriptionCheckoutHandler), not
// just have a plan imposed on them by a super admin. Authoring plans
// (create/edit/delete pricing) stays super_admin-only below.
plansRouter.get('/', getPlans);
plansRouter.get('/:id', getPlanById);

plansRouter.post('/', requireRole('super_admin'), createPlanHandler);
plansRouter.patch('/:id', requireRole('super_admin'), updatePlanHandler);
plansRouter.delete('/:id', requireRole('super_admin'), deletePlanHandler);
