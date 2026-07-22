import { Router } from 'express';
import { requireServiceKey } from '../middleware/requireServiceKey.js';
import {
  generateInvoiceReceipt,
  sendInvoiceReceipt,
  addClientActivity,
  notifyFromWorkflow,
  pingDashboardRefresh,
  sendWhatsappWebMessage,
} from '../controllers/automationActions.controller.js';

// Everything under here is for n8n's own HTTP Request nodes to call back
// into this app — a separate, deliberately narrow route namespace gated
// by requireServiceKey (a shared secret), not the normal user-facing
// requireAuth/Bearer-token flow.
export const automationActionsRouter = Router();

automationActionsRouter.use(requireServiceKey);

automationActionsRouter.post('/invoices/:id/receipt', generateInvoiceReceipt);
automationActionsRouter.post('/invoices/:id/send-receipt', sendInvoiceReceipt);
automationActionsRouter.post('/clients/:id/activity', addClientActivity);
automationActionsRouter.post('/notify', notifyFromWorkflow);
automationActionsRouter.post('/dashboard/refresh-ping', pingDashboardRefresh);
automationActionsRouter.post('/whatsapp-web/send', sendWhatsappWebMessage);
