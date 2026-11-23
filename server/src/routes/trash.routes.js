import { Router } from 'express';
import { getTrash, restoreItem, permanentlyDeleteItem } from '../controllers/trash.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const trashRouter = Router();

// Restoring/permanently deleting records is an admin-level action —
// employees never had a reason to reach this, it just wasn't gated
// before employee accounts (as opposed to a single owner) existed.
trashRouter.use(requireAuth, requireRole('super_admin', 'owner', 'admin'));
trashRouter.get('/', getTrash);
trashRouter.post('/:entityType/:id/restore', restoreItem);
trashRouter.delete('/:entityType/:id', permanentlyDeleteItem);
