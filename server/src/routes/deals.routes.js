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

export const dealsRouter = Router();

dealsRouter.use(requireAuth);
dealsRouter.get('/pipelines', listPipelines);
dealsRouter.get('/summary', getPipelineSummary);
dealsRouter.get('/', listDeals);
dealsRouter.post('/', createDeal);
dealsRouter.patch('/:id', updateDeal);
dealsRouter.delete('/:id', deleteDeal);
dealsRouter.post('/:id/create-proposal', createProposalFromDeal);
