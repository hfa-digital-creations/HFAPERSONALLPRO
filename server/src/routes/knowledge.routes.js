import { Router } from 'express';
import { search, remove } from '../controllers/knowledge.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const knowledgeRouter = Router();

knowledgeRouter.use(requireAuth);
knowledgeRouter.get('/search', search);
knowledgeRouter.delete('/:id', remove);
