import { Router } from 'express';
import { health } from '../controllers/system.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const systemRouter = Router();

systemRouter.get('/health', requireAuth, health);
