import { z } from 'zod';
import { generateContent, listContent } from '../services/marketing.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const generateSchema = z.object({
  topic: z.string().min(1).max(200),
  platform: z.enum(['instagram', 'facebook', 'linkedin', 'google', 'general']).default('instagram'),
  campaignId: z.string().uuid().optional().nullable(),
  clientId: z.string().uuid().optional().nullable(),
});

export const generate = asyncHandler(async (req, res, next) => {
  const body = generateSchema.parse(req.body);
  try {
    const item = await generateContent({ ...body, createdBy: req.user.id });
    res.status(201).json({ content: item });
  } catch (err) {
    next(new ApiError(502, `AI engine failed to generate content: ${err.message}`));
  }
});

export const list = asyncHandler(async (req, res) => {
  const content = await listContent();
  res.json({ content });
});
