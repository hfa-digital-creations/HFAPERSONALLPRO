import { getConversionEngineOverview } from '../services/conversionEngineAnalytics.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getOverview = asyncHandler(async (req, res) => {
  res.json(await getConversionEngineOverview());
});
