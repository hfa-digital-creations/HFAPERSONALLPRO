import { Router } from 'express';
import {
  listPipelines,
  listDeals,
  getPipelineSummary,
  createDeal,
  updateDeal,
  deleteDeal,
  createProposalFromDeal,
} from '../controllers/deals.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../services/permissions.service.js';

export const dealsRouter = Router();

dealsRouter.use(requireAuth);
dealsRouter.get('/pipelines', listPipelines);
dealsRouter.get('/summary', requirePermission('deals', 'view'), getPipelineSummary);
dealsRouter.get('/', requirePermission('deals', 'view'), listDeals);
dealsRouter.post('/', requirePermission('deals', 'create'), createDeal);
dealsRouter.patch('/:id', requirePermission('deals', 'edit'), updateDeal);
dealsRouter.delete('/:id', requirePermission('deals', 'delete'), deleteDeal);
dealsRouter.post('/:id/create-proposal', requirePermission('proposals', 'create'), createProposalFromDeal);
