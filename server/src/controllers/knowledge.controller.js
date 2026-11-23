import { z } from 'zod';
import { searchKnowledge, createManualEntry, updateManualEntry, listKnowledgeEntries } from '../services/knowledge.service.js';
import { getEffectiveOrganizationId, isSuperAdmin } from '../services/permissions.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

export const search = asyncHandler(async (req, res) => {
  const q = z.string().min(1).parse(req.query.q);
  const results = await searchKnowledge(q, getEffectiveOrganizationId(req));
  res.json({ results });
});

// Plain listing (not semantic search) for the admin's knowledge-base
// management UI — see spec section 8 "View stored knowledge".
export const list = asyncHandler(async (req, res) => {
  const entries = await listKnowledgeEntries(getEffectiveOrganizationId(req));
  res.json({ entries });
});

const manualEntrySchema = z.object({
  title: z.string().min(1).max(200),
  category: z.enum(['business_info', 'services', 'products', 'pricing', 'policies', 'faq', 'target_customers', 'processes', 'contact_info', 'brand', 'other']).optional(),
  content: z.string().min(1),
});

// Only admin/super_admin author the org's business knowledge (spec
// section 8: "Admin should be able to manage each organization's
// knowledge base") — an employee can search it (via `search` above) but
// never edit what the AI knows.
function assertCanManageKnowledge(req) {
  if (!isSuperAdmin(req.user.role) && req.user.role !== 'admin') {
    throw new ApiError(403, 'Only an admin can manage the knowledge base.');
  }
}

export const createEntry = asyncHandler(async (req, res) => {
  assertCanManageKnowledge(req);
  const body = manualEntrySchema.parse(req.body);
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'No organization in context — a super admin must be viewing an organization to add knowledge for it.');

  const document = await createManualEntry({ ...body, organizationId, createdBy: req.user.id });
  res.status(201).json({ entry: document });
});

const updateEntrySchema = manualEntrySchema.partial();

export const updateEntry = asyncHandler(async (req, res) => {
  assertCanManageKnowledge(req);
  const body = updateEntrySchema.parse(req.body);
  if (Object.keys(body).length === 0) throw new ApiError(400, 'Nothing to update');

  const document = await updateManualEntry(req.params.id, body);
  if (!document) throw new ApiError(404, 'Knowledge entry not found');
  res.json({ entry: document });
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
