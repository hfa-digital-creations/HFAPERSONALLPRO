import { Router } from 'express';
import { verifyWebhook, receiveWebhook } from '../controllers/metaWebhook.controller.js';

// Deliberately outside requireAuth entirely — this is Meta's own server
// calling us, not a logged-in user. Signature verification
// (X-Hub-Signature-256, checked inside receiveWebhook) is what stands in
// for auth here.
export const metaWebhookRouter = Router();

metaWebhookRouter.get('/', verifyWebhook);
metaWebhookRouter.post('/', receiveWebhook);
