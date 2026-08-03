import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';
import { listActivePricedRateCards } from './serviceRateCard.service.js';
import { createProposalRecord } from '../controllers/proposals.controller.js';
import { notifyUser } from './notification.service.js';
import { deliverQuotation } from './whatsappWebConversation.service.js';

// Default GST rate used everywhere else a proposal/invoice gets created
// in this app (deals.controller.js's deal->proposal conversion,
// DocumentsPage.tsx's manual-creation forms) — matched here rather than
// inventing a separate default for AI-generated ones.
const DEFAULT_TAX_RATE = 18;

function buildPrompt({ client, rateCards }) {
  const catalog = rateCards
    .map((r) => `- "${r.sub_service}" (${r.category}, ${r.price_type}): ₹${Number(r.price).toLocaleString('en-IN')}${r.description ? ` — ${r.description}` : ''}`)
    .join('\n');

  return `You are preparing a project quotation for HFA Digital Creations from a WhatsApp lead conversation.

Lead: ${client.name}${client.company ? ` (${client.company})` : ''}, ${client.city || 'city unknown'}
Stated budget: ${client.budget}
Their requirement, in their own words as gathered by the sales AI:
${client.requirement_details}

CATALOG — the ONLY services and prices that exist. You may only select from this exact list; you must NEVER invent a service or a price that isn't here, and you must copy each "subService" value EXACTLY as written below (character for character) so it can be matched back to this catalog:
${catalog}

Select every catalog item that genuinely applies to what the lead described, with a realistic quantity (e.g. 3 for a 3-month marketing retainer, 1 for a one-time build). Do not select something irrelevant just to pad the quotation, and do not skip something the lead clearly needs. If nothing in the catalog genuinely fits their requirement, return an empty items array.

Respond with ONLY valid JSON, no markdown fences, no commentary, in exactly this shape:
{"requirementNarrative": "<a warm, client-facing 3-5 sentence paragraph summarizing your understanding of what they need and why — this goes directly into the quotation PDF the client reads, so write it TO the client, not about them>", "items": [{"subService": "<exact catalog name>", "quantity": <integer>}], "notes": "<1-2 sentence note on timeline/payment expectations if relevant, or empty string>"}`;
}

// Idempotency guard — a lead's requirement/budget can keep getting
// re-saved (save_lead_details overwrites, not appends) after the fields
// first became complete, e.g. if they add more detail later; this
// ensures generateQuotationForClient (called from that same save path)
// never produces a second quotation for the same client.
async function hasExistingAiQuotation(clientId) {
  const { rows } = await query(
    `SELECT id FROM proposals WHERE client_id = $1 AND source = 'whatsapp_ai' AND deleted_at IS NULL LIMIT 1`,
    [clientId]
  );
  return rows.length > 0;
}

async function notifyAdmins(title, body, link) {
  const { rows } = await query(`SELECT id FROM users WHERE role IN ('owner', 'admin') AND is_active = true`);
  await Promise.all(rows.map((u) => notifyUser(u.id, { title, body, link })));
}

export async function generateQuotationForClient(clientId, chatId) {
  if (await hasExistingAiQuotation(clientId)) return null;

  const { rows: clientRows } = await query('SELECT * FROM clients WHERE id = $1', [clientId]);
  const client = clientRows[0];
  if (!client || !client.requirement_details || !client.budget) return null;

  const rateCards = await listActivePricedRateCards();
  if (rateCards.length === 0) {
    // Never send an empty/zero-price quotation before real pricing is
    // configured — flag it for a human instead. See 061_seed_service_
    // rate_cards.sql: every seeded row starts with price = NULL on
    // purpose.
    await notifyAdmins(
      'Lead ready for a quotation — no service pricing configured yet',
      `${client.name} has given a complete requirement and budget, but Settings > Service Pricing has no priced services yet, so no quotation could be generated. Add real prices there, then create one manually.`,
      '/settings'
    );
    return null;
  }

  const provider = getAiProvider();
  const prompt = buildPrompt({ client, rateCards });
  const { content: raw } = await provider.chat({ messages: [{ role: 'user', content: prompt }] });

  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Gemini did not return a parseable JSON response for quotation generation.');
  let parsed;
  try {
    parsed = JSON.parse(match[0]);
  } catch (err) {
    throw new Error(`Gemini returned invalid JSON for quotation generation: ${err.message}`);
  }

  // The AI chooses WHICH catalog items apply and their quantities, but
  // pricing itself is always looked up fresh from the trusted rate-card
  // rows below — never taken from anything the model might also have
  // emitted. A subService name that doesn't exactly match a real
  // catalog row (hallucination, typo) is dropped rather than guessed at.
  const rateCardBySubService = new Map(rateCards.map((r) => [r.sub_service, r]));
  const items = [];
  for (const raw of Array.isArray(parsed.items) ? parsed.items : []) {
    const rateCard = rateCardBySubService.get(raw.subService);
    if (!rateCard) {
      console.warn(`[quotation] AI selected unknown service "${raw.subService}" — dropped, not in the priced catalog.`);
      continue;
    }
    const quantity = Number.isFinite(Number(raw.quantity)) && Number(raw.quantity) > 0 ? Math.round(Number(raw.quantity)) : 1;
    items.push({
      description: `${rateCard.sub_service}${rateCard.price_type === 'monthly' ? ` (Monthly x${quantity})` : ''}`,
      quantity,
      unitPrice: Number(rateCard.price),
      scopeDetail: rateCard.description || undefined,
    });
  }

  if (items.length === 0) {
    await notifyAdmins(
      'Lead ready for a quotation — nothing matched the price list',
      `${client.name}'s requirement didn't match any priced service in Settings > Service Pricing. Review their requirement and either add a matching service or create a quotation manually.`,
      `/crm/${clientId}`
    );
    return null;
  }

  const proposal = await createProposalRecord({
    clientId,
    title: `Quotation for ${client.name}${client.company ? ` — ${client.company}` : ''}`,
    items,
    taxRate: DEFAULT_TAX_RATE,
    notes: parsed.notes || null,
    createdBy: client.owner_id || null,
    source: 'whatsapp_ai',
    whatsappWebChatId: chatId,
    requirementNarrative: parsed.requirementNarrative || client.requirement_details,
    budget: client.budget,
  });

  if (chatId) {
    await deliverQuotation(chatId, proposal).catch((err) =>
      console.error('[quotation] failed to deliver over WhatsApp:', err.message)
    );
  }

  return proposal;
}
