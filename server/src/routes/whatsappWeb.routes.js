import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import {
  listAccounts,
  createAccount,
  disconnectAccount,
  deleteAccount,
  listChats,
  listMessages,
  markChatRead,
  sendMessage,
  listLabels,
  createLabel,
  listQuickReplies,
  createQuickReply,
} from '../controllers/whatsappWeb.controller.js';

export const whatsappWebRouter = Router();
whatsappWebRouter.use(requireAuth);

whatsappWebRouter.get('/accounts', listAccounts);
whatsappWebRouter.post('/accounts', createAccount);
whatsappWebRouter.post('/accounts/:id/disconnect', disconnectAccount);
whatsappWebRouter.delete('/accounts/:id', deleteAccount);

whatsappWebRouter.get('/chats', listChats);
whatsappWebRouter.get('/chats/:id/messages', listMessages);
whatsappWebRouter.post('/chats/:id/read', markChatRead);
whatsappWebRouter.post('/chats/:id/send', sendMessage);

whatsappWebRouter.get('/labels', listLabels);
whatsappWebRouter.post('/labels', createLabel);

whatsappWebRouter.get('/quick-replies', listQuickReplies);
whatsappWebRouter.post('/quick-replies', createQuickReply);
