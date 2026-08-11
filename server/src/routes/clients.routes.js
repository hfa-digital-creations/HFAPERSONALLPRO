import { Router } from 'express';
import {
  listClients,
  getClient,
  createClient,
  updateClient,
  deleteClient,
  createActivity,
  generateInsights,
} from '../controllers/clients.controller.js';
import { listMessagesForClient } from '../controllers/whatsappWeb.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../services/permissions.service.js';

export const clientsRouter = Router();

clientsRouter.use(requireAuth);
clientsRouter.get('/', requirePermission('clients', 'view'), listClients);
clientsRouter.get('/:id', requirePermission('clients', 'view'), getClient);
clientsRouter.post('/', requirePermission('clients', 'create'), createClient);
clientsRouter.patch('/:id', requirePermission('clients', 'edit'), updateClient);
clientsRouter.delete('/:id', requirePermission('clients', 'delete'), deleteClient);
clientsRouter.post('/:id/activities', requirePermission('clients', 'edit'), createActivity);
clientsRouter.post('/:id/ai-insights', requirePermission('clients', 'edit'), generateInsights);
clientsRouter.get('/:id/whatsapp-messages', requirePermission('clients', 'view'), listMessagesForClient);
