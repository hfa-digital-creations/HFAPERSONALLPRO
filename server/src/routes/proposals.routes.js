import { Router } from 'express';
import {
  listProposals,
  createProposal,
  updateProposalStatus,
  downloadProposal,
  convertProposalToInvoice,
  deleteProposal,
} from '../controllers/proposals.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const proposalsRouter = Router();

proposalsRouter.use(requireAuth);
proposalsRouter.get('/', listProposals);
proposalsRouter.post('/', createProposal);
proposalsRouter.patch('/:id/status', updateProposalStatus);
proposalsRouter.post('/:id/convert-to-invoice', convertProposalToInvoice);
proposalsRouter.get('/:id/download/:format', downloadProposal);
proposalsRouter.delete('/:id', deleteProposal);
