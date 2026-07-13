import { z } from 'zod';
import { searchKnowledge } from '../services/knowledge.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const search = asyncHandler(async (req, res) => {
  const q = z.string().min(1).parse(req.query.q);
  const results = await searchKnowledge(q);
  res.json({ results });
});
