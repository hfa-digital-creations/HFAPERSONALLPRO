import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  listServiceRateCards,
  createServiceRateCard,
  updateServiceRateCard,
  deleteServiceRateCard,
} from '../controllers/serviceRateCard.controller.js';

export const serviceRateCardsRouter = Router();
serviceRateCardsRouter.use(requireAuth);

serviceRateCardsRouter.get('/', listServiceRateCards);
// Same "highest-stakes setting" posture as workspace_settings — these
// prices flow directly into real quotations sent to real leads.
serviceRateCardsRouter.post('/', requireRole('super_admin', 'owner', 'admin'), createServiceRateCard);
serviceRateCardsRouter.patch('/:id', requireRole('super_admin', 'owner', 'admin'), updateServiceRateCard);
serviceRateCardsRouter.delete('/:id', requireRole('super_admin', 'owner', 'admin'), deleteServiceRateCard);
