import { Router } from 'express';
import { getConnectUrl, handleCallback, listAccounts, disconnectAccount, setDefaultNumber } from '../controllers/whatsappAuth.controller.js';
import {
  sendMessage,
  listPendingDrafts,
  approveDraft,
  declineDraft,
  listMessagesForClient,
  listConversations,
  listRecentMessages,
} from '../controllers/whatsappMessages.controller.js';
import { getSettings, updateSettings } from '../controllers/workspaceSettings.controller.js';
import { getTemplates, createTemplate, getMetaTemplatesForAccount } from '../controllers/whatsappTemplates.controller.js';
import { getOverview } from '../controllers/conversionEngine.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const whatsappRouter = Router();

// Not behind requireAuth — Meta redirects the browser here directly with
// no Authorization header; the signed `state` param (see
// whatsappAuth.controller.js) ties this back to the right user.
whatsappRouter.get('/callback', handleCallback);

whatsappRouter.get('/connect-url', requireAuth, getConnectUrl);
whatsappRouter.get('/accounts', requireAuth, listAccounts);
whatsappRouter.post('/accounts/:id/disconnect', requireAuth, disconnectAccount);
whatsappRouter.post('/phone-numbers/:id/set-default', requireAuth, setDefaultNumber);
whatsappRouter.post('/messages/send', requireAuth, sendMessage);
whatsappRouter.get('/messages/recent', requireAuth, listRecentMessages);

whatsappRouter.get('/conversations', requireAuth, listConversations);
whatsappRouter.get('/clients/:id/messages', requireAuth, listMessagesForClient);

whatsappRouter.get('/drafts', requireAuth, listPendingDrafts);
whatsappRouter.post('/drafts/:id/approve', requireAuth, approveDraft);
whatsappRouter.post('/drafts/:id/decline', requireAuth, declineDraft);

whatsappRouter.get('/settings', requireAuth, getSettings);
whatsappRouter.patch('/settings', requireAuth, requireRole('owner', 'admin'), updateSettings);

whatsappRouter.get('/templates', requireAuth, getTemplates);
whatsappRouter.post('/templates', requireAuth, requireRole('owner', 'admin'), createTemplate);
whatsappRouter.get('/accounts/:id/meta-templates', requireAuth, getMetaTemplatesForAccount);

whatsappRouter.get('/conversion-engine', requireAuth, getOverview);
