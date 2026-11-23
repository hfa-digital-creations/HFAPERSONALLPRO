import { query } from '../config/db.js';
import { generateProposalFiles } from './documents.service.js';
import { deliverQuotation } from './whatsappWebConversation.service.js';

// Fixed by explicit instruction — a lead negotiating on price gets a
// flat, one-time 2% off, never more, never negotiated further per-lead.
// Not a workspace setting (unlike GST) since this is a sales-policy
// constant, not something meant to vary.
const NEGOTIATION_DISCOUNT_PERCENT = 2;

// Only ever the AI-generated quotation, matching quotationGenerator
// .service.js's own source scoping — a manually-created proposal isn't
// part of this automated flow.
async function getLatestAiProposal(clientId) {
  const { rows } = await query(
    `SELECT * FROM proposals WHERE client_id = $1 AND source = 'whatsapp_ai' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [clientId]
  );
  return rows[0] || null;
}

// One-time, capped discount — discount_percent > 0 already applied is
// the guard against a second negotiation stacking another cut.
// Regenerates and re-sends the actual PDF (not just a promise) so the
// lead receives a real updated document, matching the "never tell a
// lead something happened that didn't" standard the WhatsApp system
// prompt already holds itself to elsewhere.
//
// A lead can still push back after the one discount is spent — allowed
// up to 2 such pushbacks (negotiation_pushback_count) before escalating:
// the 1st gets the AI holding the line on value (unchanged, status
// 'already_discounted'); the 2nd switches to offering a human callback
// (status 'escalate_to_human') instead of just repeating itself a 3rd
// time. Per explicit instruction: still only ever ONE real discount —
// this counter never grants a second cut, only changes what the AI says.
export async function negotiateQuotationPrice(clientId, chatId) {
  const proposal = await getLatestAiProposal(clientId);
  if (!proposal) return { status: 'no_quotation' };
  if (Number(proposal.discount_percent) > 0) {
    const { rows } = await query(
      `UPDATE proposals SET negotiation_pushback_count = negotiation_pushback_count + 1 WHERE id = $1 RETURNING negotiation_pushback_count`,
      [proposal.id]
    );
    const pushbackCount = rows[0].negotiation_pushback_count;
    return {
      status: pushbackCount >= 2 ? 'escalate_to_human' : 'already_discounted',
      total: Number(proposal.total_amount),
    };
  }

  const subtotal = Number(proposal.subtotal);
  const taxRate = Number(proposal.tax_rate);
  const discountAmount = Math.round(subtotal * (NEGOTIATION_DISCOUNT_PERCENT / 100) * 100) / 100;
  const discountedBase = subtotal - discountAmount;
  const taxAmount = Math.round(discountedBase * (taxRate / 100) * 100) / 100;
  const total = Math.round((discountedBase + taxAmount) * 100) / 100;

  const { rows } = await query(
    `UPDATE proposals SET discount_percent = $2, tax_amount = $3, total_amount = $4, updated_at = now() WHERE id = $1 RETURNING *`,
    [proposal.id, NEGOTIATION_DISCOUNT_PERCENT, taxAmount, total]
  );
  let updated = rows[0];

  const { rows: clientRows } = await query('SELECT name, company, phone FROM clients WHERE id = $1', [clientId]);
  const client = clientRows[0];

  const { pdfPath, docxPath } = await generateProposalFiles(updated, client?.name, client?.company, client?.phone);
  const { rows: finalRows } = await query(
    `UPDATE proposals SET pdf_path = $2, docx_path = $3, updated_at = now() WHERE id = $1 RETURNING *`,
    [updated.id, pdfPath, docxPath]
  );
  updated = finalRows[0];

  if (chatId) {
    await deliverQuotation(chatId, updated).catch((err) =>
      console.error('[quotation] failed to deliver negotiated quotation over WhatsApp:', err.message)
    );
  }

  return { status: 'applied', total };
}
