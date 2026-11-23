import { getRevenueSummary } from '../services/revenue.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getSummary = asyncHandler(async (req, res) => {
  const summary = await getRevenueSummary();
  res.json(summary);
});
