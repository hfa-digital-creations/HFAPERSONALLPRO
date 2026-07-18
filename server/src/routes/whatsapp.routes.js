import { Router } from 'express';
import { getConnectUrl, handleCallback, listAccounts, disconnectAccount } from '../controllers/whatsappAuth.controller.js';
import { sendMessage } from '../controllers/whatsappMessages.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const whatsappRouter = Router();

// Not behind requireAuth — Meta redirects the browser here directly with
// no Authorization header; the signed `state` param (see
// whatsappAuth.controller.js) ties this back to the right user.
whatsappRouter.get('/callback', handleCallback);

whatsappRouter.get('/connect-url', requireAuth, getConnectUrl);
whatsappRouter.get('/accounts', requireAuth, listAccounts);
whatsappRouter.post('/accounts/:id/disconnect', requireAuth, disconnectAccount);
whatsappRouter.post('/messages/send', requireAuth, sendMessage);
