import { Router } from 'express';
import {
  listOrganizations,
  getOrganization,
  createOrganization,
  updateOrganization,
} from '../controllers/organizations.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const organizationsRouter = Router();

organizationsRouter.use(requireAuth, requireRole('super_admin'));
organizationsRouter.get('/', listOrganizations);
organizationsRouter.post('/', createOrganization);
organizationsRouter.get('/:id', getOrganization);
organizationsRouter.patch('/:id', updateOrganization);
