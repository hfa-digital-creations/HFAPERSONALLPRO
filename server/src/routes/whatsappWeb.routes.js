import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  listAccounts,
  createAccount,
  setAutomationDefault,
  disconnectAccount,
  deleteAccount,
  listChats,
  listMessages,
  markChatRead,
  sendMessage,
  resumeChat,
  listLabels,
  createLabel,
  listQuickReplies,
  createQuickReply,
  listPendingDrafts,
  previewDraftMedia,
  approveDraft,
  declineDraft,
  listMessagesForClient,
} from '../controllers/whatsappWeb.controller.js';
import { getSettings, updateSettings } from '../controllers/workspaceSettings.controller.js';
import { getOverview } from '../controllers/conversionEngine.controller.js';

export const whatsappWebRouter = Router();
whatsappWebRouter.use(requireAuth);

whatsappWebRouter.get('/accounts', listAccounts);
whatsappWebRouter.post('/accounts', createAccount);
whatsappWebRouter.post('/accounts/:id/set-automation-default', setAutomationDefault);
whatsappWebRouter.post('/accounts/:id/disconnect', disconnectAccount);
whatsappWebRouter.delete('/accounts/:id', deleteAccount);

whatsappWebRouter.get('/chats', listChats);
whatsappWebRouter.get('/chats/:id/messages', listMessages);
whatsappWebRouter.post('/chats/:id/read', markChatRead);
whatsappWebRouter.post('/chats/:id/send', sendMessage);
whatsappWebRouter.post('/chats/:id/resume', resumeChat);

whatsappWebRouter.get('/labels', listLabels);
whatsappWebRouter.post('/labels', createLabel);

whatsappWebRouter.get('/quick-replies', listQuickReplies);
whatsappWebRouter.post('/quick-replies', createQuickReply);

whatsappWebRouter.get('/drafts', listPendingDrafts);
whatsappWebRouter.get('/drafts/:id/preview', previewDraftMedia);
whatsappWebRouter.post('/drafts/:id/approve', approveDraft);
whatsappWebRouter.post('/drafts/:id/decline', declineDraft);

whatsappWebRouter.get('/clients/:id/messages', listMessagesForClient);
whatsappWebRouter.get('/conversion-engine', getOverview);

// workspaceSettings.controller.js and conversionEngine.controller.js
// needed zero internal changes — both already went through
// conversionEngineAnalytics.service.js/workspaceSettings.service.js,
// which were adapted in place. Only their mount point moves here from
// the deleted whatsapp.routes.js.
whatsappWebRouter.get('/settings', getSettings);
whatsappWebRouter.patch('/settings', requireRole('super_admin', 'owner', 'admin'), updateSettings);
