import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';

function toVectorLiteral(embedding) {
  return `[${embedding.join(',')}]`;
}

// content_items/research_reports are never org-scoped themselves
// (Marketing/Research stayed on the per-user feature-toggle system, see
// migration 070's own note) — callers that only have createdBy (not an
// organizationId already at hand from an org-scoped row like an invoice
// or proposal) fall back to that user's own organization here, same
// resolution the 076 backfill migration used.
async function resolveOrganizationId(organizationId, createdBy) {
  if (organizationId) return organizationId;
  if (!createdBy) return null;
  const { rows } = await query('SELECT organization_id FROM users WHERE id = $1', [createdBy]);
  return rows[0]?.organization_id || null;
}

export async function indexDocument({
  title,
  kind,
  proposalId,
  invoiceId,
  contentItemId,
  researchReportId,
  clientId,
  filePath,
  mimeType,
  createdBy,
  organizationId,
  category,
  content,
}) {
  const resolvedOrgId = await resolveOrganizationId(organizationId, createdBy);
  const { rows } = await query(
    `INSERT INTO documents (title, kind, proposal_id, invoice_id, content_item_id, research_report_id, client_id, file_path, mime_type, created_by, organization_id, category)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING *`,
    [
      title,
      kind,
      proposalId || null,
      invoiceId || null,
      contentItemId || null,
      researchReportId || null,
      clientId || null,
      filePath || null,
      mimeType || null,
      createdBy || null,
      resolvedOrgId,
      category || null,
    ]
  );
  const document = rows[0];

  const provider = getAiProvider();
  const embedding = await provider.embed(content);

  await query(
    `INSERT INTO knowledge_chunks (document_id, content, embedding) VALUES ($1, $2, $3)`,
    [document.id, content, toVectorLiteral(embedding)]
  );

  return document;
}

// Admin-authored business knowledge (spec section 7/8) — FAQs, policies,
// pricing, services, whatever an admin wants the org's AI to know that
// isn't already captured by a generated proposal/invoice. Thin wrapper
// over indexDocument with kind fixed to 'manual' so the admin UI can
// filter these apart from system-generated entries.
export async function createManualEntry({ title, category, content, organizationId, createdBy }) {
  return indexDocument({ title, kind: 'manual', category, organizationId, createdBy, content });
}

// Re-embeds only when content actually changed — an edit that only
// renames the title/category shouldn't cost an extra embedding call for
// text that's identical to what's already indexed.
export async function updateManualEntry(documentId, { title, category, content }) {
  const { rows: existingRows } = await query('SELECT * FROM documents WHERE id = $1 AND kind = $2 AND deleted_at IS NULL', [documentId, 'manual']);
  const existing = existingRows[0];
  if (!existing) return null;

  const sets = [];
  const values = [documentId];
  if (title !== undefined) { values.push(title); sets.push(`title = $${values.length}`); }
  if (category !== undefined) { values.push(category); sets.push(`category = $${values.length}`); }
  sets.push('updated_at = now()');

  const { rows } = await query(`UPDATE documents SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, values);
  const document = rows[0];

  if (content !== undefined) {
    const provider = getAiProvider();
    const embedding = await provider.embed(content);
    // One chunk per manual entry (same coarse-grained shape indexDocument
    // already uses) — replace rather than append, so editing never leaves
    // a stale duplicate chunk searchKnowledge could still surface.
    await query('DELETE FROM knowledge_chunks WHERE document_id = $1', [documentId]);
    await query('INSERT INTO knowledge_chunks (document_id, content, embedding) VALUES ($1, $2, $3)', [
      documentId,
      content,
      toVectorLiteral(embedding),
    ]);
  }

  return document;
}

// Browsing/management view for the admin UI — every knowledge-base entry
// for an org (not a semantic search, a plain listing), newest first.
export async function listKnowledgeEntries(organizationId) {
  const { rows } = await query(
    `SELECT d.id, d.title, d.kind, d.category, d.created_at, d.updated_at,
            (SELECT k.content FROM knowledge_chunks k WHERE k.document_id = d.id ORDER BY k.created_at ASC LIMIT 1) AS content
     FROM documents d
     WHERE d.deleted_at IS NULL AND d.organization_id = $1
     ORDER BY d.created_at DESC`,
    [organizationId || null]
  );
  return rows;
}

// organizationId is required — a null/undefined value means "no
// organization", which correctly matches nothing (documents.organization_id
// IS NULL rows are legacy/orphaned, never surfaced to a real org's
// search) rather than silently falling back to a global cross-tenant
// search the way this function used to work before organization_id
// existed at all.
export async function searchKnowledge(questionText, organizationId, limit = 10) {
  const provider = getAiProvider();
  const embedding = await provider.embed(questionText);

  const { rows } = await query(
    `SELECT d.id, d.title, d.kind, d.client_id, d.created_at,
            k.content, 1 - (k.embedding <=> $1) AS similarity
     FROM knowledge_chunks k
     JOIN documents d ON d.id = k.document_id
     WHERE d.deleted_at IS NULL AND d.organization_id = $3
     ORDER BY k.embedding <=> $1
     LIMIT $2`,
    [toVectorLiteral(embedding), limit, organizationId || null]
  );
  return rows;
}
