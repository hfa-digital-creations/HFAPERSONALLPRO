import { z } from 'zod';
import { searchKnowledge } from '../services/knowledge.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

export const search = asyncHandler(async (req, res) => {
  const q = z.string().min(1).parse(req.query.q);
  const results = await searchKnowledge(q);
  res.json({ results });
});

export const remove = asyncHandler(async (req, res) => {
  // Removes this entry from the searchable knowledge base only (soft —
  // see trash.service.js's 'document' entry). documents.proposal_id/
  // invoice_id/content_item_id/research_report_id reference the source
  // row — deleting a document never cascades back up to delete the
  // source proposal, invoice, content item, or research report.
  const deleted = await softDelete('document', req.params.id);
  if (!deleted) throw new ApiError(404, 'Knowledge document not found');
  res.status(204).send();
});
