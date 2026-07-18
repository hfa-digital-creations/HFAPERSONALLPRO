import { Router, urlencoded } from 'express';
import {
  verifyWebhook,
  receiveWebhook,
  handleDataDeletion,
  getDataDeletionStatus,
  getDataDeletionInfo,
} from '../controllers/metaWebhook.controller.js';

// Deliberately outside requireAuth entirely — this is Meta's own server
// calling us, not a logged-in user. Signature verification
// (X-Hub-Signature-256, checked inside receiveWebhook) is what stands in
// for auth here.
export const metaWebhookRouter = Router();

metaWebhookRouter.get('/', verifyWebhook);
metaWebhookRouter.post('/', receiveWebhook);

// Meta POSTs signed_request as application/x-www-form-urlencoded, not
// JSON like the leadgen webhook above — scoped urlencoded() parser here
// only, rather than adding it to the global app.js middleware stack for
// one route.
metaWebhookRouter.post('/data-deletion', urlencoded({ extended: false }), handleDataDeletion);
metaWebhookRouter.get('/data-deletion-status/:code', getDataDeletionStatus);
metaWebhookRouter.get('/data-deletion-info', getDataDeletionInfo);
