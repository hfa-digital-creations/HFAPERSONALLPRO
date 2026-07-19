import { Router } from 'express';
import { listRecentEvents, downloadTemplate } from '../controllers/automation.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const automationRouter = Router();

automationRouter.get('/events/recent', requireAuth, listRecentEvents);
automationRouter.get('/templates/:templateId', requireAuth, downloadTemplate);
