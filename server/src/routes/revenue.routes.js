import { Router } from 'express';
import { getSummary } from '../controllers/revenue.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const revenueRouter = Router();

revenueRouter.use(requireAuth, requireRole('super_admin'));
revenueRouter.get('/summary', getSummary);
