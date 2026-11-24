import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getSettings, updateSettings, listCalls, createCall, getCall, getPublicCall, getCallRecording, sendCallLink } from '../controllers/salesCaller.controller.js';

export const salesCallerRouter = Router();

// The client-facing call page — no login, the unguessable token is the key.
salesCallerRouter.get('/public/:token', getPublicCall);

salesCallerRouter.use(requireAuth, requireRole('super_admin', 'owner', 'admin'));
salesCallerRouter.get('/settings', getSettings);
salesCallerRouter.put('/settings', updateSettings);
salesCallerRouter.get('/calls', listCalls);
salesCallerRouter.post('/calls', createCall);
salesCallerRouter.get('/calls/:id', getCall);
salesCallerRouter.get('/calls/:id/recording', getCallRecording);
salesCallerRouter.post('/calls/:id/send-whatsapp', sendCallLink);
