import { query } from '../config/db.js';
import { generateProposalFiles, computeTotals } from '../services/documents.service.js';
import { indexDocument } from '../services/knowledge.service.js';
import { generateContent } from '../services/marketing.service.js';
import { generateCeoDigest } from '../services/ceoMode.service.js';

/**
 * Lightweight intent router for the CEO Agent's example flows from the
 * product spec ("Create quotation for AM Properties.", "Show pending
 * quotations."). This runs before the LLM call so these actions work
 * deterministically even on the stub provider — real NL understanding
 * (arbitrary phrasing, multi-turn slot filling) is a later-phase upgrade
 * once Ollama function-calling is wired in.
 */
const CREATE_QUOTATION_RE = /create\s+(?:a\s+)?(?:quotation|proposal)\s+for\s+(.+?)[.!?]*$/i;
const PENDING_QUOTATIONS_RE = /(?:show|list).*pending.*(?:quotation|proposal)/i;
const PENDING_INVOICES_RE = /(?:show|list).*pending.*invoice/i;
const GENERATE_CONTENT_RE =
  /generate\s+(?:an?\s+)?(instagram|facebook|linkedin)?\s*(reel|post|caption|carousel)\s*(?:for|about)?\s*(.+?)?[.!?]*$/i;
const CEO_MODE_RE = /how('?s| is)\s+(my|the|our)\s+(company|business)\s+doing|business\s+overview|company\s+overview/i;

async function findOrCreateClient(name, userId) {
  const existing = await query('SELECT * FROM clients WHERE name ILIKE $1 LIMIT 1', [name]);
  if (existing.rows[0]) return existing.rows[0];

  const { rows } = await query(
    `INSERT INTO clients (name, status, owner_id) VALUES ($1, 'lead', $2) RETURNING *`,
    [name, userId]
  );
  return rows[0];
}

async function createQuotation(clientName, userId) {
  const client = await findOrCreateClient(clientName, userId);

  const items = [{ description: 'Service / Consulting', quantity: 1, unitPrice: 0 }];
  const { subtotal, taxAmount, total } = computeTotals(items, 0);

  const { rows } = await query(
    `INSERT INTO proposals (client_id, title, items, subtotal, tax_rate, tax_amount, total_amount, created_by)
     VALUES ($1, $2, $3, $4, 0, $5, $6, $7)
     RETURNING *`,
    [client.id, `Quotation for ${client.name}`, JSON.stringify(items), subtotal, taxAmount, total, userId]
  );
  let proposal = rows[0];

  const { pdfPath, docxPath } = await generateProposalFiles(proposal, client.name);
  const updated = await query(
    `UPDATE proposals SET pdf_path = $2, docx_path = $3, updated_at = now() WHERE id = $1 RETURNING *`,
    [proposal.id, pdfPath, docxPath]
  );
  proposal = updated.rows[0];

  indexDocument({
    title: `Proposal: ${proposal.title}`,
    kind: 'proposal',
    proposalId: proposal.id,
    clientId: client.id,
    filePath: pdfPath,
    mimeType: 'application/pdf',
    createdBy: userId,
    content: `Draft quotation for ${client.name}, created via AI Assistant. Placeholder line items — edit pricing in Documents.`,
  }).catch((err) => console.error('[knowledge] failed to index proposal:', err.message));

  return {
    content: `Done. Created a draft quotation for ${client.name} (PDF + DOCX generated). Open it under Documents to fill in real line items and pricing before sending.`,
    meta: { proposalId: proposal.id, clientId: client.id },
  };
}

async function listPendingQuotations() {
  const { rows } = await query(
    `SELECT p.title, c.name AS client_name, p.total_amount
     FROM proposals p LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.status IN ('draft', 'sent')
     ORDER BY p.created_at DESC LIMIT 10`
  );
  if (rows.length === 0) return { content: 'No pending quotations right now.' };

  const lines = rows.map((r) => `- ${r.title}${r.client_name ? ` (${r.client_name})` : ''}`).join('\n');
  return { content: `There are ${rows.length} pending quotation(s):\n${lines}` };
}

async function listPendingInvoices() {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0) AS total
     FROM invoices WHERE status IN ('unpaid', 'overdue')`
  );
  const { count, total } = rows[0];
  if (count === 0) return { content: 'No pending invoices right now.' };
  return { content: `There are ${count} pending invoice(s) worth Rs. ${Number(total).toLocaleString('en-IN')}. Would you like a reminder sent?` };
}

async function generateSocialContent(platform, topic, userId) {
  const resolvedPlatform = (platform || 'instagram').toLowerCase();
  const resolvedTopic = topic?.trim() || 'HFA Digital Creations';

  const item = await generateContent({
    topic: resolvedTopic,
    platform: resolvedPlatform,
    createdBy: userId,
  });

  return {
    content: `Generated. **${item.hook}**\n\n${item.caption}\n\n${item.hashtags}\n\nSuggested time: ${item.suggested_posting_time}\n\nOpen Marketing to review and schedule it.`,
    meta: { contentItemId: item.id },
  };
}

export async function tryHandleAction(message, userId) {
  const createMatch = CREATE_QUOTATION_RE.exec(message);
  if (createMatch) {
    return createQuotation(createMatch[1].trim(), userId);
  }
  if (PENDING_QUOTATIONS_RE.test(message)) {
    return listPendingQuotations();
  }
  if (PENDING_INVOICES_RE.test(message)) {
    return listPendingInvoices();
  }
  const contentMatch = GENERATE_CONTENT_RE.exec(message);
  if (contentMatch) {
    return generateSocialContent(contentMatch[1], contentMatch[3], userId);
  }
  if (CEO_MODE_RE.test(message)) {
    const { digest } = await generateCeoDigest();
    return { content: digest };
  }
  return null;
}
