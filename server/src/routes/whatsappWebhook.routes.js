import { Router } from 'express';
import { verifyWebhook, receiveWebhook } from '../controllers/whatsappWebhook.controller.js';

// Deliberately outside requireAuth entirely — this is Meta's own server
// calling us, not a logged-in user. Signature verification
// (X-Hub-Signature-256, checked inside receiveWebhook) is what stands in
// for auth here, same as metaWebhookRouter.
export const whatsappWebhookRouter = Router();

whatsappWebhookRouter.get('/', verifyWebhook);
whatsappWebhookRouter.post('/', receiveWebhook);
