import { Router } from 'express';
import { getTrash, restoreItem, permanentlyDeleteItem } from '../controllers/trash.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const trashRouter = Router();

trashRouter.use(requireAuth);
trashRouter.get('/', getTrash);
trashRouter.post('/:entityType/:id/restore', restoreItem);
trashRouter.delete('/:entityType/:id', permanentlyDeleteItem);
