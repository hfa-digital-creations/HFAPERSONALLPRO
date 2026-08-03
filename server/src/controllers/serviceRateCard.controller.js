import { z } from 'zod';
import {
  listRateCards,
  createRateCard,
  updateRateCard,
  deleteRateCard,
} from '../services/serviceRateCard.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const listServiceRateCards = asyncHandler(async (req, res) => {
  res.json({ rateCards: await listRateCards() });
});

const createSchema = z.object({
  category: z.string().min(1).max(100),
  subService: z.string().min(1).max(150),
  description: z.string().max(2000).optional(),
  price: z.number().nonnegative().optional().nullable(),
  priceType: z.enum(['fixed', 'starting_at', 'monthly']).optional(),
  sortOrder: z.number().int().optional(),
});

export const createServiceRateCard = asyncHandler(async (req, res) => {
  const body = createSchema.parse(req.body);
  const row = await createRateCard(body);
  res.status(201).json({ rateCard: row });
});

const updateSchema = z.object({
  category: z.string().min(1).max(100).optional(),
  subService: z.string().min(1).max(150).optional(),
  description: z.string().max(2000).optional().nullable(),
  price: z.number().nonnegative().optional().nullable(),
  priceType: z.enum(['fixed', 'starting_at', 'monthly']).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

export const updateServiceRateCard = asyncHandler(async (req, res) => {
  const body = updateSchema.parse(req.body);
  const row = await updateRateCard(req.params.id, body);
  if (!row) throw new ApiError(404, 'Rate card entry not found');
  res.json({ rateCard: row });
});

export const deleteServiceRateCard = asyncHandler(async (req, res) => {
  const deleted = await deleteRateCard(req.params.id);
  if (!deleted) throw new ApiError(404, 'Rate card entry not found');
  res.status(204).send();
});
