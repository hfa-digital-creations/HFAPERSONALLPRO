import { z } from 'zod';
import { query } from '../config/db.js';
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

export const remove = asyncHandler(async (req, res) => {
  // documents.research_report_id cascades the indexed knowledge-base copy
  // automatically (025_document_source_links.sql).
  const { rowCount } = await query('DELETE FROM research_reports WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ApiError(404, 'Research report not found');
  res.status(204).send();
});
