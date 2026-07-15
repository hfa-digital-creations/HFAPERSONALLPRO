import { Router } from 'express';
import {
  listClients,
  getClient,
  createClient,
  updateClient,
  deleteClient,
  createActivity,
} from '../controllers/clients.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const clientsRouter = Router();

clientsRouter.use(requireAuth);
clientsRouter.get('/', listClients);
clientsRouter.get('/:id', getClient);
clientsRouter.post('/', createClient);
clientsRouter.patch('/:id', updateClient);
clientsRouter.delete('/:id', deleteClient);
clientsRouter.post('/:id/activities', createActivity);
