import { Router } from 'express';
import {
  register,
  login,
  refresh,
  logout,
  me,
  setWakeWord,
  listUsers,
  setNotificationPreferences,
  getInviteInfo,
  acceptUserInvite,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const authRouter = Router();

authRouter.post('/register', register);
authRouter.post('/login', login);
authRouter.post('/refresh', refresh);
authRouter.post('/logout', logout);
authRouter.get('/me', requireAuth, me);
authRouter.patch('/wake-word', requireAuth, setWakeWord);
authRouter.patch('/notification-preferences', requireAuth, setNotificationPreferences);
authRouter.get('/users', requireAuth, listUsers);
authRouter.get('/invites/:token', getInviteInfo);
authRouter.post('/invites/:token/accept', acceptUserInvite);
