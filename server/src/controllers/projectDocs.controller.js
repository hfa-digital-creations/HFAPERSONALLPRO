import { z } from 'zod';
import { query } from '../config/db.js';
import { indexDocument } from '../services/knowledge.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const listProjectDocs = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT pd.id, pd.project_id, pd.parent_doc_id, pd.title, pd.sort_order, pd.created_at, pd.updated_at,
            u.name AS created_by_name
     FROM project_docs pd
     LEFT JOIN users u ON u.id = pd.created_by
     WHERE pd.project_id = $1
     ORDER BY pd.sort_order ASC, pd.created_at ASC`,
    [req.params.projectId]
  );
  res.json({ docs: rows });
});

export const getProjectDoc = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT pd.*, u.name AS created_by_name FROM project_docs pd
     LEFT JOIN users u ON u.id = pd.created_by
     WHERE pd.id = $1`,
    [req.params.id]
  );
  const doc = rows[0];
  if (!doc) throw new ApiError(404, 'Doc not found');
  res.json({ doc });
});

const docSchema = z.object({
  title: z.string().min(1).max(200),
  content: z.string().optional(),
  parentDocId: z.string().uuid().optional().nullable(),
});

async function deletePreviousKnowledgeEntry(knowledgeDocumentId) {
  if (!knowledgeDocumentId) return;
  await query('DELETE FROM knowledge_chunks WHERE document_id = $1', [knowledgeDocumentId]);
  await query('DELETE FROM documents WHERE id = $1', [knowledgeDocumentId]);
}

/**
 * Re-indexes a doc's current content, replacing whatever knowledge entry
 * it had before (project_docs.knowledge_document_id) — otherwise every
 * save would leave a stale duplicate in the knowledge base instead of an
 * up-to-date single entry.
 */
async function indexProjectDoc(doc, projectId, previousKnowledgeDocumentId) {
  await deletePreviousKnowledgeEntry(previousKnowledgeDocumentId);

  const { rows } = await query('SELECT name, client_id FROM projects WHERE id = $1', [projectId]);
  const project = rows[0];
  const indexed = await indexDocument({
    title: `Doc: ${doc.title} (${project?.name || 'project'})`,
    kind: 'other',
    clientId: project?.client_id || null,
    createdBy: doc.created_by,
    content: `${doc.title}\n\n${doc.content}`,
  });

  await query('UPDATE project_docs SET knowledge_document_id = $2 WHERE id = $1', [doc.id, indexed.id]);
}

export const createProjectDoc = asyncHandler(async (req, res) => {
  const body = docSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO project_docs (project_id, parent_doc_id, title, content, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [req.params.projectId, body.parentDocId || null, body.title, body.content || '', req.user.id]
  );
  const doc = rows[0];

  // Awaited, not fire-and-forget: a save that races the previous save's
  // async indexing before it wrote back knowledge_document_id would delete
  // the wrong (or no) prior entry, leaving an orphaned duplicate behind.
  await indexProjectDoc(doc, req.params.projectId, null).catch((err) =>
    console.error('[knowledge] failed to index project doc:', err.message)
  );

  res.status(201).json({ doc });
});

export const updateProjectDoc = asyncHandler(async (req, res) => {
  const body = docSchema.partial().parse(req.body);
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const { rows: currentRows } = await query('SELECT * FROM project_docs WHERE id = $1', [req.params.id]);
  if (!currentRows[0]) throw new ApiError(404, 'Doc not found');
  const current = currentRows[0];

  // Snapshot the pre-edit content so version history is real, not just a
  // label — only when content actually changes, not on a title-only edit.
  if (body.content !== undefined && body.content !== current.content) {
    await query('INSERT INTO project_doc_versions (doc_id, content, edited_by) VALUES ($1, $2, $3)', [
      req.params.id,
      current.content,
      req.user.id,
    ]);
  }

  const columnMap = { title: 'title', content: 'content', parentDocId: 'parent_doc_id' };
  const setClause = fields.map((f, i) => `${columnMap[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const { rows } = await query(
    `UPDATE project_docs SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  const doc = rows[0];

  await indexProjectDoc(doc, doc.project_id, current.knowledge_document_id).catch((err) =>
    console.error('[knowledge] failed to index project doc:', err.message)
  );

  res.json({ doc });
});

export const deleteProjectDoc = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT knowledge_document_id FROM project_docs WHERE id = $1', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Doc not found');

  await deletePreviousKnowledgeEntry(rows[0].knowledge_document_id);
  await query('DELETE FROM project_docs WHERE id = $1', [req.params.id]);
  res.status(204).send();
});

export const listProjectDocVersions = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT pv.*, u.name AS edited_by_name FROM project_doc_versions pv
     LEFT JOIN users u ON u.id = pv.edited_by
     WHERE pv.doc_id = $1 ORDER BY pv.created_at DESC`,
    [req.params.id]
  );
  res.json({ versions: rows });
});
