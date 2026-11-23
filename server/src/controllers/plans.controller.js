import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { FEATURE_KEYS } from '../config/features.js';
import { listPlans, getPlan, createPlan, updatePlan, deletePlan } from '../services/plans.service.js';

export const getPlans = asyncHandler(async (req, res) => {
  const plans = await listPlans();
  res.json({ plans, featureKeys: FEATURE_KEYS });
});

export const getPlanById = asyncHandler(async (req, res) => {
  const plan = await getPlan(req.params.id);
  res.json({ plan });
});

const planSchema = z.object({
  name: z.string().min(2).max(100),
  price: z.number().nonnegative(),
  billingInterval: z.enum(['monthly', 'yearly']).default('monthly'),
  description: z.string().optional(),
  featureKeys: z.array(z.enum(FEATURE_KEYS)).default([]),
  chatbotCreditsIncluded: z.number().int().nonnegative().optional(),
});

export const createPlanHandler = asyncHandler(async (req, res) => {
  const body = planSchema.parse(req.body);
  const plan = await createPlan({ ...body, createdBy: req.user.id });
  res.status(201).json({ plan });
});

const updatePlanSchema = planSchema.partial().extend({ isActive: z.boolean().optional() });

export const updatePlanHandler = asyncHandler(async (req, res) => {
  const body = updatePlanSchema.parse(req.body);
  const plan = await updatePlan(req.params.id, body);
  res.json({ plan });
});

export const deletePlanHandler = asyncHandler(async (req, res) => {
  await deletePlan(req.params.id);
  res.status(204).send();
});
