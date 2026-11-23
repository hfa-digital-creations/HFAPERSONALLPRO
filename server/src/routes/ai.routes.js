import { Router } from 'express';
import {
  getConversations,
  getConversationHistory,
  chat,
  confirmToolCall,
  searchMemory,
  ceoDigest,
  removeConversation,
  transcribeAudio,
} from '../controllers/ai.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { getMyFacts, putMyFact, deleteMyFact } from '../controllers/userMemory.controller.js';

export const aiRouter = Router();

aiRouter.use(requireAuth);
aiRouter.get('/conversations', getConversations);
aiRouter.get('/conversations/:id', getConversationHistory);
aiRouter.delete('/conversations/:id', removeConversation);
aiRouter.post('/chat', chat);
aiRouter.post('/chat/confirm', confirmToolCall);
aiRouter.get('/memory/search', searchMemory);
aiRouter.get('/memory/facts', getMyFacts);
aiRouter.put('/memory/facts', putMyFact);
aiRouter.delete('/memory/facts/:key', deleteMyFact);
aiRouter.get('/ceo-digest', ceoDigest);
aiRouter.post('/transcribe', transcribeAudio);
