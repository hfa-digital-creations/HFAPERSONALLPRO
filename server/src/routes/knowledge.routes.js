import { Router } from 'express';
import { search, list, createEntry, updateEntry, remove } from '../controllers/knowledge.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const knowledgeRouter = Router();

knowledgeRouter.use(requireAuth);
knowledgeRouter.get('/search', search);
knowledgeRouter.get('/', list);
knowledgeRouter.post('/', createEntry);
knowledgeRouter.patch('/:id', updateEntry);
knowledgeRouter.delete('/:id', remove);
