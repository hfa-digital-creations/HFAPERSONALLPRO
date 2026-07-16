import { Router } from 'express';
import {
  listTickets,
  getTicket,
  createTicket,
  updateTicket,
  deleteTicket,
  addComment,
} from '../controllers/support.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const supportRouter = Router();

supportRouter.use(requireAuth);
supportRouter.get('/tickets', listTickets);
supportRouter.post('/tickets', createTicket);
supportRouter.get('/tickets/:id', getTicket);
supportRouter.patch('/tickets/:id', updateTicket);
supportRouter.delete('/tickets/:id', deleteTicket);
supportRouter.post('/tickets/:id/comments', addComment);
