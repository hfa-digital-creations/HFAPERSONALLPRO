import { Router } from 'express';
import { create, list, getDetail, send, upload } from '../controllers/promoCampaigns.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const promoCampaignsRouter = Router();

promoCampaignsRouter.use(requireAuth);
promoCampaignsRouter.get('/', list);
promoCampaignsRouter.post('/', upload.single('media'), create);
promoCampaignsRouter.get('/:id', getDetail);
promoCampaignsRouter.post('/:id/send', send);
