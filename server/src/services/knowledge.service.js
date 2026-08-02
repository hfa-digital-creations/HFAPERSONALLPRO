import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';

function toVectorLiteral(embedding) {
  return `[${embedding.join(',')}]`;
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
  content,
}) {
  const { rows } = await query(
    `INSERT INTO documents (title, kind, proposal_id, invoice_id, content_item_id, research_report_id, client_id, file_path, mime_type, created_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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

export async function searchKnowledge(questionText, limit = 10) {
  const provider = getAiProvider();
  const embedding = await provider.embed(questionText);

  const { rows } = await query(
    `SELECT d.id, d.title, d.kind, d.client_id, d.created_at,
            k.content, 1 - (k.embedding <=> $1) AS similarity
     FROM knowledge_chunks k
     JOIN documents d ON d.id = k.document_id
     WHERE d.deleted_at IS NULL
     ORDER BY k.embedding <=> $1
     LIMIT $2`,
    [toVectorLiteral(embedding), limit]
  );
  return rows;
}
