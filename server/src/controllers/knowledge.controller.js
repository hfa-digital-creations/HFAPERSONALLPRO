import { z } from 'zod';
import { query } from '../config/db.js';
import { searchKnowledge } from '../services/knowledge.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const search = asyncHandler(async (req, res) => {
  const q = z.string().min(1).parse(req.query.q);
  const results = await searchKnowledge(q);
  res.json({ results });
});

export const remove = asyncHandler(async (req, res) => {
  // Removes this entry (and its knowledge_chunks, ON DELETE CASCADE) from
  // the searchable knowledge base only. documents.proposal_id/invoice_id/
  // content_item_id/research_report_id reference the source row — deleting
  // a document never cascades back up to delete the source proposal,
  // invoice, content item, or research report.
  const { rowCount } = await query('DELETE FROM documents WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ApiError(404, 'Knowledge document not found');
  res.status(204).send();
});
