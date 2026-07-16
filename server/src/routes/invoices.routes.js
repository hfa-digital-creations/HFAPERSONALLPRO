import { Router } from 'express';
import {
  listInvoices,
  createInvoice,
  updateInvoiceStatus,
  downloadInvoice,
  deleteInvoice,
} from '../controllers/invoices.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const invoicesRouter = Router();

invoicesRouter.use(requireAuth);
invoicesRouter.get('/', listInvoices);
invoicesRouter.post('/', createInvoice);
invoicesRouter.patch('/:id/status', updateInvoiceStatus);
invoicesRouter.get('/:id/download', downloadInvoice);
invoicesRouter.delete('/:id', deleteInvoice);
