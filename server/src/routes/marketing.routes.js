import { Router } from 'express';
import { generate, list, remove } from '../controllers/marketing.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const marketingRouter = Router();

marketingRouter.use(requireAuth);
marketingRouter.get('/content', list);
marketingRouter.post('/content/generate', generate);
marketingRouter.delete('/content/:id', remove);
