import { Router } from 'express';
import { createRequireServiceKey } from '../middleware/requireServiceKey.js';
import { env } from '../config/env.js';
import { reportQrCode, reportPairingCode, reportReady, reportDisconnected, reportInboundMessage } from '../controllers/whatsappWebInternal.controller.js';

export const whatsappWebInternalRouter = Router();
whatsappWebInternalRouter.use(
  createRequireServiceKey(env.whatsappWeb.serviceApiKey, 'WHATSAPP_WEB_SERVICE_API_KEY')
);

whatsappWebInternalRouter.post('/accounts/:id/qr', reportQrCode);
whatsappWebInternalRouter.post('/accounts/:id/code', reportPairingCode);
whatsappWebInternalRouter.post('/accounts/:id/ready', reportReady);
whatsappWebInternalRouter.post('/accounts/:id/disconnected', reportDisconnected);
whatsappWebInternalRouter.post('/accounts/:id/message', reportInboundMessage);
