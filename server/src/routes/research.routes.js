import { Router } from 'express';
import { create, list, remove } from '../controllers/research.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const researchRouter = Router();

researchRouter.use(requireAuth);
researchRouter.get('/', list);
researchRouter.post('/', create);
researchRouter.delete('/:id', remove);
