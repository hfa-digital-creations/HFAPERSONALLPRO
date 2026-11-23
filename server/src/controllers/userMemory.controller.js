import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { listFacts, setFact, deleteFact } from '../services/userMemory.service.js';

// The signed-in user's own assistant memory (Settings → Voice assistant).

export const getMyFacts = asyncHandler(async (req, res) => {
  res.json({ facts: await listFacts(req.user.id) });
});

export const putMyFact = asyncHandler(async (req, res) => {
  const { key, value } = z.object({ key: z.string().min(1).max(60), value: z.string().min(1).max(1000) }).parse(req.body);
  res.json({ fact: await setFact(req.user.id, key, value) });
});

export const deleteMyFact = asyncHandler(async (req, res) => {
  const removed = await deleteFact(req.user.id, req.params.key);
  if (!removed) throw new ApiError(404, 'Not found');
  res.status(204).end();
});
