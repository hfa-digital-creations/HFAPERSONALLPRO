import { Router } from 'express';
import {
  getConversations,
  getConversationHistory,
  chat,
  searchMemory,
} from '../controllers/ai.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const aiRouter = Router();

aiRouter.use(requireAuth);
aiRouter.get('/conversations', getConversations);
aiRouter.get('/conversations/:id', getConversationHistory);
aiRouter.post('/chat', chat);
aiRouter.get('/memory/search', searchMemory);
