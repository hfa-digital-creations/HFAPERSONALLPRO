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
import { requirePermission } from '../services/permissions.service.js';

export const proposalsRouter = Router();

proposalsRouter.use(requireAuth);
proposalsRouter.get('/', requirePermission('proposals', 'view'), listProposals);
proposalsRouter.post('/', requirePermission('proposals', 'create'), createProposal);
proposalsRouter.patch('/:id/status', requirePermission('proposals', 'edit'), updateProposalStatus);
proposalsRouter.post('/:id/convert-to-invoice', requirePermission('invoices', 'create'), convertProposalToInvoice);
proposalsRouter.get('/:id/download/:format', requirePermission('proposals', 'view'), downloadProposal);
proposalsRouter.delete('/:id', requirePermission('proposals', 'delete'), deleteProposal);
