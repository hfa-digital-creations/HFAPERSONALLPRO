import { z } from 'zod';
import { query } from '../config/db.js';
import { generateProposalFiles, computeTotals } from '../services/documents.service.js';
import { indexDocument } from '../services/knowledge.service.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import { createInvoiceRecord } from './invoices.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

const itemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
});

const proposalSchema = z.object({
  clientId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  title: z.string().min(1).max(200),
  items: z.array(itemSchema).min(1),
  taxRate: z.number().min(0).max(100).optional().default(0),
  notes: z.string().optional(),
});

export const listProposals = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, c.name AS client_name
     FROM proposals p
     LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.deleted_at IS NULL
     ORDER BY p.created_at DESC`
  );
  res.json({ proposals: rows });
});

/**
 * Shared by the direct "create proposal" endpoint and deal-to-proposal
 * generation — both need the same PDF/DOCX/knowledge-indexing steps, just
 * sourced from different inputs (a form body vs. an existing deal's fields).
 */
export async function createProposalRecord({
  clientId,
  projectId,
  dealId,
  title,
  items,
  taxRate,
  notes,
  createdBy,
  source = 'manual',
  whatsappWebChatId = null,
  requirementNarrative = null,
  budget = null,
  budgetFit = null,
  budgetNote = null,
  projectTimeline = null,
  deliverables = [],
}) {
  const { subtotal, taxAmount, total } = computeTotals(items, taxRate);

  let clientName = null;
  let clientCompany = null;
  let clientPhone = null;
  if (clientId) {
    const { rows } = await query('SELECT name, company, phone FROM clients WHERE id = $1', [clientId]);
    clientName = rows[0]?.name ?? null;
    clientCompany = rows[0]?.company ?? null;
    clientPhone = rows[0]?.phone ?? null;
  }

  const { rows } = await query(
    `INSERT INTO proposals (client_id, project_id, deal_id, title, items, subtotal, tax_rate, tax_amount, total_amount, notes, created_by, source, whatsapp_web_chat_id, requirement_narrative, client_budget, budget_fit, budget_note, project_timeline, deliverables)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
     RETURNING *`,
    [
      clientId || null,
      projectId || null,
      dealId || null,
      title,
      JSON.stringify(items),
      subtotal,
      taxRate,
      taxAmount,
      total,
      notes || null,
      createdBy,
      source,
      whatsappWebChatId,
      requirementNarrative,
      budget,
      budgetFit,
      budgetNote,
      projectTimeline,
      JSON.stringify(deliverables || []),
    ]
  );
  let proposal = rows[0];

  const { pdfPath, docxPath } = await generateProposalFiles(proposal, clientName, clientCompany, clientPhone);

  const updated = await query(
    `UPDATE proposals SET pdf_path = $2, docx_path = $3, updated_at = now() WHERE id = $1 RETURNING *`,
    [proposal.id, pdfPath, docxPath]
  );
  proposal = updated.rows[0];

  indexDocument({
    title: `Proposal: ${proposal.title}${clientName ? ` for ${clientName}` : ''}`,
    kind: 'proposal',
    proposalId: proposal.id,
    clientId,
    filePath: pdfPath,
    mimeType: 'application/pdf',
    createdBy,
    content: `Proposal "${proposal.title}" for ${clientName || 'unspecified client'}. Items: ${items
      .map((i) => `${i.description} x${i.quantity} @ ${i.unitPrice}`)
      .join(', ')}. Total: ${total}. ${notes || ''}`,
  }).catch((err) => console.error('[knowledge] failed to index proposal:', err.message));

  return proposal;
}

export const createProposal = asyncHandler(async (req, res) => {
  const body = proposalSchema.parse(req.body);
  const proposal = await createProposalRecord({ ...body, createdBy: req.user.id });
  res.status(201).json({ proposal });
});

export const updateProposalStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['draft', 'sent', 'accepted', 'rejected']) }).parse(req.body);
  const { rows } = await query(
    `UPDATE proposals SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, status]
  );
  if (!rows[0]) throw new ApiError(404, 'Proposal not found');
  res.json({ proposal: rows[0] });
});

/**
 * Shared by the HTTP conversion endpoint and the AI action router — both
 * need the same NET15-default/status-advance behavior for turning an
 * existing proposal into a billable invoice.
 */
export async function convertProposalToInvoiceRecord(proposalId, userId) {
  const { rows } = await query('SELECT * FROM proposals WHERE id = $1', [proposalId]);
  const proposal = rows[0];
  if (!proposal) throw new ApiError(404, 'Proposal not found');

  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 15); // NET15 default — no due date was ever set on a proposal

  const invoice = await createInvoiceRecord({
    clientId: proposal.client_id,
    projectId: proposal.project_id,
    proposalId: proposal.id,
    items: proposal.items,
    taxRate: Number(proposal.tax_rate),
    dueDate: dueDate.toISOString().slice(0, 10),
    createdBy: userId,
  });

  if (proposal.status === 'draft' || proposal.status === 'sent') {
    await query(`UPDATE proposals SET status = 'accepted', updated_at = now() WHERE id = $1`, [proposal.id]);
  }

  return { invoice, proposal };
}

export const convertProposalToInvoice = asyncHandler(async (req, res) => {
  const { invoice } = await convertProposalToInvoiceRecord(req.params.id, req.user.id);
  res.status(201).json({ invoice });
});

const DOWNLOAD_CONTENT_TYPES = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export const downloadProposal = asyncHandler(async (req, res) => {
  const format = z.enum(['pdf', 'docx']).parse(req.params.format);
  const { rows } = await query('SELECT * FROM proposals WHERE id = $1', [req.params.id]);
  const proposal = rows[0];
  if (!proposal) throw new ApiError(404, 'Proposal not found');

  const objectKey = format === 'pdf' ? proposal.pdf_path : proposal.docx_path;
  if (!objectKey) throw new ApiError(404, `No ${format} generated for this proposal`);

  await streamObjectToResponse(objectKey, res, {
    filename: `${proposal.title}.${format}`,
    contentType: DOWNLOAD_CONTENT_TYPES[format],
  });
});

export const deleteProposal = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM proposals WHERE id = $1', [req.params.id]);
  const proposal = rows[0];
  if (!proposal) throw new ApiError(404, 'Proposal not found');

  await softDelete('proposal', req.params.id);

  res.status(204).send();
});
