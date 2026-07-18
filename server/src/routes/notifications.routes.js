import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { listNotifications, markNotificationRead, markAllNotificationsRead } from '../controllers/notifications.controller.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', listNotifications);
notificationsRouter.patch('/read-all', markAllNotificationsRead);
notificationsRouter.patch('/:id/read', markNotificationRead);
