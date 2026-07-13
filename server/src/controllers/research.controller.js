import { z } from 'zod';
import { researchTopic, listResearchReports } from '../services/research.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const topicSchema = z.object({ topic: z.string().min(1).max(200) });

export const create = asyncHandler(async (req, res, next) => {
  const { topic } = topicSchema.parse(req.body);
  try {
    const result = await researchTopic(topic, req.user.id);
    if (!result.available) {
      return res.status(200).json({ available: false, message: result.message });
    }
    res.status(201).json({ available: true, report: result.report });
  } catch (err) {
    next(new ApiError(502, `Research failed: ${err.message}`));
  }
});

export const list = asyncHandler(async (req, res) => {
  const reports = await listResearchReports();
  res.json({ reports });
});
