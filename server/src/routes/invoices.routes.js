import { Router } from 'express';
import {
  listInvoices,
  createInvoice,
  updateInvoiceStatus,
  downloadInvoice,
  deleteInvoice,
} from '../controllers/invoices.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../services/permissions.service.js';

export const invoicesRouter = Router();

invoicesRouter.use(requireAuth);
invoicesRouter.get('/', requirePermission('invoices', 'view'), listInvoices);
invoicesRouter.post('/', requirePermission('invoices', 'create'), createInvoice);
invoicesRouter.patch('/:id/status', requirePermission('invoices', 'edit'), updateInvoiceStatus);
invoicesRouter.get('/:id/download', requirePermission('invoices', 'view'), downloadInvoice);
invoicesRouter.delete('/:id', requirePermission('invoices', 'delete'), deleteInvoice);
