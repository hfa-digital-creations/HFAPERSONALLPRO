import { query } from '../config/db.js';
import { getAiProvider } from '../ai-engine/index.js';
import { listActivePricedRateCards } from './serviceRateCard.service.js';
import { createProposalRecord } from '../controllers/proposals.controller.js';
import { notifyUser } from './notification.service.js';
import { deliverQuotation } from './whatsappWebConversation.service.js';
import { getGstSettings } from './workspaceSettings.service.js';

function buildPrompt({ client, rateCards }) {
  const catalog = rateCards
    .map((r) => `- "${r.sub_service}" (${r.category}, ${r.price_type}): ₹${Number(r.price).toLocaleString('en-IN')}${r.description ? ` — ${r.description}` : ''}`)
    .join('\n');

  return `You are a senior project manager at HFA Digital Creations preparing a project proposal & quotation for a WhatsApp lead. Think and act like an experienced PM: be realistic about scope vs. budget, never oversell, and never quietly ignore what the client said they can spend.

Lead: ${client.name}${client.company ? ` (${client.company})` : ''}, ${client.city || 'city unknown'}
Stated budget: ${client.budget}
Their requirement, in their own words as gathered by the sales AI:
${client.requirement_details}

CATALOG — the ONLY services and prices that exist. You may only select from this exact list; you must NEVER invent a service or a price that isn't here, and you must copy each "subService" value EXACTLY as written below (character for character) so it can be matched back to this catalog:
${catalog}

YOUR TASK, in order:
1. Work out the full realistic scope of what they need from their requirement, using the catalog.
2. Compare that full scope's total cost against their stated budget and decide the plan:
   - Fits within (or is close to, roughly within 15% over) their stated budget → recommend the full scope. budgetFit = "within_budget".
   - Full scope clearly costs more than their budget → do NOT just list everything regardless of cost. Instead select the highest-priority subset of catalog items that fits their budget as closely as possible, and in budgetNote clearly (and kindly) explain what you scoped in now vs. what to add later as a "Phase 2" once budget allows. budgetFit = "reduced_to_fit".
   - Their stated budget is very low for any realistic version of what they're asking (e.g. an ecommerce platform for ₹5,000) → do not pad the quotation with irrelevant or filler catalog items just to hit their number. Recommend only the single most affordable, genuinely useful starting point from the catalog that moves them toward their real goal, and be honest in budgetNote that this is a starting scope they can grow later. budgetFit = "minimum_viable".
   - Budget is missing/unclear ("not sure", blank, etc.) → ignore budget-fitting and recommend the best-fit full scope. budgetFit = "budget_unclear".
3. Pick a realistic quantity for each selected item (e.g. 3 for a 3-month marketing retainer, 1 for a one-time build). Never select something irrelevant just to pad the quotation. If nothing in the catalog genuinely fits, return an empty items array. For "Reel — Custom Plan (Per Reel, Done-For-You)" specifically, quantity MUST equal the exact reel count the lead asked for (e.g. 2 for "just 2 reels a month") — never default this one to 1 unless they genuinely asked for exactly one reel.
4. Travel: HFA Digital Creations is based in Salem, Tamil Nadu. If you selected any item that involves an in-person shoot (its catalog description mentions "shoot" — e.g. Ad Shoot Production, Founder/Personal Branding Content Package, or any Reel Package) AND the lead's city above is a real city that is not Salem, you MUST also add exactly one matching "Shoot Travel — ..." catalog item (quantity 1) picked by how far that city is from Salem: nearby Tamil Nadu districts (e.g. Erode, Namakkal, Dharmapuri, Karur, Tiruchengode) get the "Nearby Districts" tier; other Tamil Nadu cities (e.g. Chennai, Coimbatore, Madurai, Trichy, Tirunelveli) get the "Other Tamil Nadu Cities" tier; any city outside Tamil Nadu gets the "Outside Tamil Nadu" tier. If the city is Salem itself, or unknown/not provided, do not add a travel item. Never add a travel item if nothing shoot-based was selected.
5. Estimate a realistic project timeline for the selected scope only (e.g. "2-3 weeks from kickoff", "4-6 weeks including 2 rounds of revisions").
6. Write 3-6 concrete, client-facing deliverable bullets describing exactly what they will receive for this plan (e.g. "A fully responsive 5-page business website", "Contact form wired to your WhatsApp number", "1 month of post-launch support"). If a travel item was added, include one deliverable line noting it (e.g. "On-location shoot in <city>, travel included").

Respond with ONLY valid JSON, no markdown fences, no commentary, in exactly this shape:
{"requirementNarrative": "<a warm, client-facing 3-5 sentence paragraph summarizing your understanding of what they need and why — this goes directly into the quotation PDF the client reads, so write it TO the client, not about them>", "budgetFit": "within_budget" | "reduced_to_fit" | "minimum_viable" | "budget_unclear", "budgetNote": "<a warm, honest, client-facing 2-4 sentence explanation of how this plan relates to their stated budget, written directly to the client — confirm it fits, or explain what's scoped down/deferred and why>", "projectTimeline": "<client-facing estimated timeline for the selected scope>", "items": [{"subService": "<exact catalog name>", "quantity": <integer>}], "deliverables": ["<concrete client-facing deliverable>"], "notes": "<1-2 sentence note on payment/next steps if relevant, or empty string>"}`;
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
  const { rows } = await query(`SELECT id FROM users WHERE role IN ('super_admin', 'owner', 'admin') AND is_active = true`);
  await Promise.all(rows.map((u) => notifyUser(u.id, { title, body, link })));
}

/**
 * replaceExisting: make a new quotation even though this client already has
 * one — used when the client picks a different plan on a sales call. The
 * older quotation is kept as history; the newest one is what negotiation and
 * payment use (they always read the latest by created_at).
 */
export async function generateQuotationForClient(clientId, chatId, { replaceExisting = false } = {}) {
  if (!replaceExisting && (await hasExistingAiQuotation(clientId))) return null;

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
    let quantity = Number.isFinite(Number(raw.quantity)) && Number(raw.quantity) > 0 ? Math.round(Number(raw.quantity)) : 1;

    // A Reel Package's monthly rate already bakes in the commitment-length
    // discount (e.g. "1-Year Plan" is priced lower per month specifically
    // because it's a 12-month commitment) — the quantity MUST equal that
    // exact duration or the client gets billed for only a fraction of what
    // they actually agreed to. Rather than trust the model to always pass
    // the right number, the duration is parsed straight out of the row's
    // own name and forced here, same "never trust AI for a consequential
    // number" stance as pricing itself.
    const durationMatch = rateCard.sub_service.match(/—\s*(\d+)-Month Plan$/i) || rateCard.sub_service.match(/—\s*1-Year Plan$/i);
    if (durationMatch) {
      quantity = durationMatch[1] ? Number(durationMatch[1]) : 12;
    }

    // A one-time cost regardless of how long the paired service bills for
    // — confirmed live that the model copied a Reel Package's 6-month
    // quantity onto the travel line too (₹4,000 became ₹24,000 for one
    // shoot). The crew travels once for the shoot, not once per billing
    // month, so this is forced to 1 the same way the duration above is
    // forced, not left to the model's judgment.
    if (rateCard.sub_service.startsWith('Shoot Travel —')) {
      quantity = 1;
    }

    // Business rule, not left to prompt-following alone: a custom reel
    // plan below the minimum isn't worth a shoot trip — 2 reels/month in
    // Salem, 5 reels/month anywhere else. The WhatsApp system prompt
    // already tells the AI to negotiate this in chat before saving the
    // requirement, but a floor here guarantees it even if a lead's
    // stated count slips through below the minimum for their city.
    if (rateCard.sub_service === 'Reel — Custom Plan (Per Reel, Done-For-You)') {
      const minReels = (client.city || '').trim().toLowerCase() === 'salem' ? 2 : 5;
      if (quantity < minReels) quantity = minReels;
    }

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

  const gst = await getGstSettings();
  const taxRate = gst.enabled ? Number(gst.percentage) : 0;

  const VALID_BUDGET_FITS = ['within_budget', 'reduced_to_fit', 'minimum_viable', 'budget_unclear'];
  const proposal = await createProposalRecord({
    clientId,
    title: `Quotation for ${client.name}${client.company ? ` — ${client.company}` : ''}`,
    items,
    taxRate,
    notes: parsed.notes || null,
    createdBy: client.owner_id || null,
    source: 'whatsapp_ai',
    whatsappWebChatId: chatId,
    requirementNarrative: parsed.requirementNarrative || client.requirement_details,
    budget: client.budget,
    budgetFit: VALID_BUDGET_FITS.includes(parsed.budgetFit) ? parsed.budgetFit : null,
    budgetNote: parsed.budgetNote || null,
    projectTimeline: parsed.projectTimeline || null,
    deliverables: Array.isArray(parsed.deliverables) ? parsed.deliverables.filter((d) => typeof d === 'string' && d.trim()) : [],
  });

  if (chatId) {
    await deliverQuotation(chatId, proposal).catch((err) =>
      console.error('[quotation] failed to deliver over WhatsApp:', err.message)
    );
  }

  return proposal;
}
