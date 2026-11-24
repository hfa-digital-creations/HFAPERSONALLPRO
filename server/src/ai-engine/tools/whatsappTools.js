import { query } from '../../config/db.js';
import { requestHumanHandoff } from '../../services/humanHandoff.service.js';
import { advanceDealForBuyingIntent } from '../../services/dealFunnelSync.service.js';
import { searchKnowledge } from '../../services/knowledge.service.js';
import { resolveOrgIdFromClient } from '../../services/permissions.service.js';

// Below the similarity threshold, a "match" is really just the least-bad
// row pgvector could find, not something actually relevant to the
// question — surfacing it would let the AI confidently answer from
// noise. Same threshold ai.controller.js's own RAG context already uses
// for the internal staff AI, kept consistent rather than picking a new
// number for this second consumer of the same search function.
const KNOWLEDGE_SIMILARITY_THRESHOLD = 0.5;

// A deliberately small, separate tool list — NOT merged into
// ai-engine/tools/index.js's ALL_TOOLS, and NOT named *.tools.js like the
// CEO-chat/voice registry, so it's obvious at a glance this isn't exposed
// to the main app's chat/voice orchestrator. The WhatsApp conversation
// agent talks to an external, unauthenticated lead — handing it the full
// CRM/Finance/HR tool registry (including destructive ones like
// delete_task) is a materially bigger risk surface than this phase's
// scope needs. ctx is {clientId, conversationId}, not {userId} — there
// is no authenticated internal user in this flow. Phase 58 adds two
// write-capable tools (advancing a deal stage, flipping a conversation
// to pending_human) — neither destructive in the delete/damage sense
// this app's orchestrator.js confirmation gate exists for, and there is
// no such gate in this loop (see whatsappOrchestrator.js's own comment)
// — both are intentionally narrow, one-directional, bounded writes.
// Pulled out of the tool list (was `get_client_context`) — this was a
// pure, deterministic DB read with no judgment involved, but exposing it
// as an LLM-callable tool meant the system prompt had to mandate "call
// this first, every turn" to guarantee the AI actually had it, which
// cost a full extra Gemini round-trip on every single reply (confirmed
// live: reply latency climbing to 8-11s once a turn also needed
// save_lead_details, i.e. 3 sequential model calls for one reply).
// whatsappOrchestrator.js now calls this directly and injects the result
// as context before the first model call, so every turn gets it for
// free instead of paying a round-trip for it.
export async function getClientContextText(clientId) {
  const { rows } = await query(
    `SELECT c.name, c.whatsapp_name, c.company, c.phone, c.phone_confirmed, c.city, c.preferred_language, c.status, c.source, c.notes,
            c.ai_services_interested, c.ai_summary, c.budget, c.requirement_details,
            (SELECT string_agg(content, ' | ' ORDER BY created_at DESC) FROM (
               SELECT content, created_at FROM client_activities WHERE client_id = c.id ORDER BY created_at DESC LIMIT 3
             ) recent) AS recent_activity
     FROM clients c WHERE c.id = $1`,
    [clientId]
  );
  const client = rows[0];
  if (!client) return 'No CRM record found for this contact.';
  // "New WhatsApp Lead" is a placeholder the CRM fills in automatically
  // on lead creation, not a real name the lead actually gave — treated
  // as "still missing" here, same as a null name, so the AI doesn't
  // mistake it for an already-known real name.
  const realName = client.name && client.name !== 'New WhatsApp Lead' ? client.name : null;
  const hasRequirement = client.ai_summary && client.ai_summary !== 'No specific requirement mentioned yet';
  // What the AI Sales Qualifier still needs (budget / decision maker / need / timeline).
  const { qualificationGaps } = await import('../../services/aiCompany/agents/qualifier.js');
  const gaps = await qualificationGaps(clientId).catch(() => '');
  return `Preferred language: ${client.preferred_language || 'not asked yet'}. Name: ${realName || `not given yet${client.whatsapp_name ? ` (their WhatsApp display name is "${client.whatsapp_name}", but that is not necessarily their real name — still ask)` : ''}`}. Phone: ${client.phone_confirmed ? client.phone : 'not confirmed by the lead yet'}. City: ${client.city || 'not provided yet'}. Requirement: ${hasRequirement ? client.ai_summary : 'not established yet — still need to find out what they actually want'}.${client.ai_services_interested ? ` Services discussed: ${client.ai_services_interested}.` : ''} Detailed requirement: ${client.requirement_details || 'not gathered yet — still need which specific sub-service (e.g. business website vs ecommerce vs multi-page) and their specific must-haves'}. Budget: ${client.budget || 'not asked yet'}. Company: ${client.company || 'unknown'}. Status: ${client.status}. Source: ${client.source || 'unknown'}.${client.recent_activity ? ` Recent activity: ${client.recent_activity}.` : ''}${gaps}`;
}

export const whatsappTools = [
  {
    name: 'save_lead_details',
    description:
      "Call this the moment the lead tells you their preferred language, their own personal name, a phone number to contact them on, their city, their company/project/business name, their budget, or new/updated detail about what they actually need — with whichever of those they just gave you (don't wait until you have all of them). Only pass the fields actually provided in their message. IMPORTANT: `name` is ONLY the lead's own personal name (a person's name, e.g. 'Vaahith') — a business, brand, project, or company name (e.g. 'Anatorix') always goes in `company`, never in `name`, even if they answered a question like \"what's the name of your project/company\". If a business-sounding answer (matching their WhatsApp display name, or clearly a brand/shop name) comes in reply to a personal-name question, put it in `company` only, leave `name` unset, and ask for their personal name separately — never copy the same value into both `name` and `company`. `phone` must be an actual phone number (digits, optionally with spaces/dashes/+country code) — never pass a phrase like \"call me\" or \"you can reach me\" as the phone value; if the lead says something like that without giving actual digits, don't call this for phone at all, just ask them to type the number. `budget` is whatever the lead says about what they're willing to spend, in their own words (a range, a number, \"not sure yet\", etc.) — save it as-is, don't convert or invent precision they didn't give. `requirementDetails` is a short, complete narrative of what they need SO FAR — which of the six services, which specific sub-type (e.g. for Website Development: business website vs ecommerce vs a multi-page custom site vs a landing page), and any specifics they've mentioned (must-have features, number of pages/products, etc.). Each call should pass the FULL updated picture, not just the newest fragment — overwrite, don't append. No email is collected.",
    parameters: {
      type: 'object',
      properties: {
        preferredLanguage: { type: 'string', description: 'The language they said they want to chat in (e.g. "English", "Tamil", "Hindi"), if they just told you' },
        name: { type: 'string', description: "The lead's own personal name — a person's name, never a business/company/project name" },
        company: { type: 'string', description: 'The name of their business, company, or project, if they just gave it' },
        phone: { type: 'string', description: 'The actual phone number digits the lead gave you — not a phrase like "call me"' },
        city: { type: 'string', description: "The lead's city, if they just gave it" },
        budget: { type: 'string', description: 'What the lead said about their budget, in their own words' },
        requirementDetails: {
          type: 'string',
          description: 'The full, updated narrative of what they need — service, specific sub-type, and specifics gathered so far. Pass the complete picture each time, not just what changed.',
        },
      },
    },
    handler: async (args, ctx) => {
      const fields = [];
      const values = [];
      let i = 1;
      if (args.preferredLanguage) {
        fields.push(`preferred_language = $${++i}`);
        values.push(args.preferredLanguage);
      }
      if (args.name) {
        fields.push(`name = $${++i}`);
        values.push(args.name);
      }
      if (args.company) {
        fields.push(`company = $${++i}`);
        values.push(args.company);
      }
      // Confirmed live: without this check, a reply like "Callme" (meant
      // as "you call me", not a number) got saved verbatim as the phone
      // value and marked phone_confirmed — even in the same turn where
      // the AI's own reply text correctly said it needed an actual
      // number. Requiring a real digit count catches exactly that
      // mismatch between what the model calls the tool with and what it
      // says in the message.
      let phoneRejected = null;
      if (args.phone) {
        const digitCount = args.phone.replace(/\D/g, '').length;
        if (digitCount >= 7 && digitCount <= 15) {
          fields.push(`phone = $${++i}`, `phone_confirmed = true`);
          values.push(args.phone);
        } else {
          phoneRejected = args.phone;
        }
      }
      if (args.city) {
        fields.push(`city = $${++i}`);
        values.push(args.city);
      }
      if (args.budget) {
        fields.push(`budget = $${++i}`);
        values.push(args.budget);
      }
      if (args.requirementDetails) {
        fields.push(`requirement_details = $${++i}`);
        values.push(args.requirementDetails);
      }
      if (fields.length === 0) {
        return {
          content: phoneRejected
            ? `Nothing saved — "${phoneRejected}" doesn't look like a real phone number (not enough digits). Ask the lead to actually type their number.`
            : 'Nothing to save — no language, name, company, phone, city, budget, or requirement detail was provided.',
        };
      }
      const { rows } = await query(
        `UPDATE clients SET ${fields.join(', ')}, updated_at = now() WHERE id = $1
         RETURNING name, phone_confirmed, city, budget, requirement_details`,
        [ctx.clientId, ...values]
      );
      const saved = Object.keys(args).filter((k) => args[k] && !(k === 'phone' && phoneRejected));

      // Once every required detail is in (this save may have been the
      // one that completed it — re-checking the fresh row, not just this
      // call's args, catches "completed by the field this exact call
      // filled in" regardless of which field that was), kick off
      // automatic quotation generation. Fire-and-forget: this tool call
      // must return immediately so the conversation keeps flowing;
      // generateQuotationForClient is itself idempotent (skips if a
      // WhatsApp-AI-sourced quotation already exists for this client).
      const client = rows[0];
      const isComplete =
        client &&
        client.name &&
        client.name !== 'New WhatsApp Lead' &&
        client.phone_confirmed &&
        client.city &&
        client.budget &&
        client.requirement_details;
      if (isComplete) {
        // Dynamic import, not a static one — quotationGenerator.service.js
        // imports deliverQuotation from whatsappWebConversation.service.js,
        // which imports runWhatsAppOrchestratorTurn from
        // whatsappOrchestrator.js, which imports this file — a static
        // import here would close that cycle. Same "never let a job/tool
        // file's own import chain circle back through the module that
        // loads it" discipline scheduler/index.js already established.
        import('../../services/quotationGenerator.service.js').then(({ generateQuotationForClient }) =>
          generateQuotationForClient(ctx.clientId, ctx.conversationId)
        ).catch((err) => console.error('[whatsapp-ai] auto quotation generation failed:', err.message));
      }

      return {
        content: `Saved: ${saved.join(', ')}.${phoneRejected ? ` "${phoneRejected}" was NOT saved as phone — it doesn't look like a real number. Ask the lead to type an actual number.` : ''}${isComplete ? ' All required details are now complete — let the lead know a detailed quotation is being prepared and will be shared shortly.' : ''}`,
      };
    },
  },
  {
    name: 'flag_buying_intent',
    description:
      'Call this when the lead shows clear buying intent — asking about next steps, ready to proceed, requesting a proposal or quote, or otherwise signaling they want to move forward. Advances their deal one stage in the sales pipeline. Never call this just because they asked a general question.',
    parameters: { type: 'object', properties: {} },
    handler: async (_args, ctx) => {
      const result = await advanceDealForBuyingIntent(ctx.clientId);
      if (!result) return { content: 'Could not update the deal pipeline — no sales pipeline is configured.' };
      return {
        content: result.created
          ? `Noted — created a new deal for this lead in "${result.stageName}".`
          : result.advanced
            ? `Noted — moved this lead's deal forward to "${result.stageName}".`
            : `Noted — this lead's deal is already at "${result.stageName}", the furthest stage that can advance automatically.`,
      };
    },
  },
  {
    name: 'negotiate_quotation_price',
    description:
      "Call this the moment the lead pushes back on price after already receiving a quotation — says it's too expensive, asks for a discount, or wants to negotiate — INCLUDING every time they push back again after that, not just the first. Automatically applies a one-time 2% discount and re-sends the updated quotation PDF on the first call. This tool enforces the 2% cap itself and tracks how many times the lead has pushed back since — follow its result exactly: it tells you whether to explain value, offer a callback, or hand off. Never call request_human_handoff directly for price pushback yourself — this tool tells you when that's needed.",
    parameters: { type: 'object', properties: {} },
    handler: async (_args, ctx) => {
      const { negotiateQuotationPrice } = await import('../../services/quotationNegotiation.service.js');
      const result = await negotiateQuotationPrice(ctx.clientId, ctx.conversationId);
      if (result.status === 'no_quotation') {
        return { content: 'No quotation has been generated for this lead yet, so there is nothing to discount — do not claim a discount was applied.' };
      }
      if (result.status === 'already_discounted') {
        return {
          content: `A 2% discount was already applied to this lead's quotation (current total ₹${result.total.toLocaleString('en-IN')}). Do NOT reduce the price further or promise another discount. Instead, explain the quality and value of the work — what's included, the craftsmanship, the support — to justify the price as-is.`,
        };
      }
      if (result.status === 'escalate_to_human') {
        return {
          content: `The lead has pushed back on price a second time since their one discount (current total ₹${result.total.toLocaleString('en-IN')}) — do NOT explain value again and do NOT discount further. Instead, tell the lead your team will personally reach out to discuss, and ask them to share a time that works for a call. Do not call request_human_handoff yet — wait for their reply with a time, then call request_human_handoff with that availability included in the reason (e.g. "Lead wants a pricing callback, available around 5pm today").`,
        };
      }
      return {
        content: `Applied a one-time 2% discount and sent the updated quotation PDF to the lead — new total is ₹${result.total.toLocaleString('en-IN')}. Let the lead know the updated quote is on its way with the discount applied.`,
      };
    },
  },
  {
    name: 'confirm_quotation_and_request_payment',
    description:
      "Call this the moment the lead EXPLICITLY confirms they want to proceed with their quotation — e.g. \"yes let's go ahead\", \"ok I'll pay\", \"sounds good, how do I pay\", \"confirmed\" — and ALSO call it again any time the lead later asks for the payment link again (\"send it again\", \"didn't get it\", \"resend the link\"). Converts the quotation to an invoice (safe to call more than once — it won't create a duplicate) and sends a real Razorpay payment link over WhatsApp; if a link already exists, it resends that same link instead of creating a new one. If payment collection isn't connected yet, it notifies a team member instead so the lead's confirmation is never silently dropped — tell the lead a team member will share payment details shortly in that case, don't claim a link was sent when it wasn't.",
    parameters: { type: 'object', properties: {} },
    handler: async (_args, ctx) => {
      const { confirmQuotationAndRequestPayment } = await import('../../services/quotationPayment.service.js');
      const result = await confirmQuotationAndRequestPayment(ctx.clientId, ctx.conversationId);
      if (result.status === 'no_quotation') {
        return { content: 'No quotation has been generated for this lead yet — there is nothing to confirm. Do not claim a payment link was sent.' };
      }
      if (result.status === 'not_configured' || result.status === 'link_failed') {
        return {
          content: `Payment could not be collected automatically right now (invoice ${result.invoiceNumber}, ₹${result.total.toLocaleString('en-IN')}). A team member has been notified and will share payment details directly. Tell the lead a team member will follow up shortly with payment details — do NOT say a payment link was sent.`,
        };
      }
      if (result.status === 'already_sent') {
        return { content: `The existing payment link (₹${result.total.toLocaleString('en-IN')}) has been resent to the lead just now. Let them know it's on its way again — don't tell them to scroll up and find the old one themselves.` };
      }
      return {
        content: `Sent a real Razorpay payment link over WhatsApp for invoice ${result.invoiceNumber}, ₹${result.total.toLocaleString('en-IN')}. Let the lead know it's on its way and that work begins right after payment.`,
      };
    },
  },
  {
    name: 'search_business_knowledge',
    description:
      "Call this when a lead asks something specific about this business — a policy, an FAQ, pricing detail, process, or any business-specific fact — that ISN'T already covered by the six services listed in your instructions or the standard reel/social pricing tiers. Searches ONLY this organization's own knowledge base (never another organization's). If it returns no relevant result, you MUST say the information isn't available right now rather than guessing or inventing an answer — never hallucinate a policy, price, or fact that wasn't returned.",
    parameters: {
      type: 'object',
      properties: { query: { type: 'string', description: "The lead's question, in their own words" } },
      required: ['query'],
    },
    handler: async (args, ctx) => {
      const organizationId = await resolveOrgIdFromClient(ctx.clientId);
      if (!organizationId) {
        return { content: 'This lead has no organization on file — no knowledge base to search. Answer only from what you already know, and never invent specifics.' };
      }
      const results = await searchKnowledge(args.query, organizationId, 3);
      const relevant = results.filter((r) => r.similarity > KNOWLEDGE_SIMILARITY_THRESHOLD);
      if (relevant.length === 0) {
        return { content: "No relevant information found in this organization's knowledge base for that question. Tell the lead you don't have that information handy right now, and offer to have a team member follow up — do NOT guess or make up an answer." };
      }
      return {
        content: `Found in the knowledge base:\n${relevant.map((r) => `- ${r.content}`).join('\n')}\n\nAnswer the lead's question using ONLY the information above — do not add anything not stated here.`,
      };
    },
  },
  {
    name: 'suggest_sales_call',
    description:
      'Call this when the lead is clearly interested and a short voice call would help — they want to discuss their needs in detail, ask how it works, or say they would like to talk. It does NOT send anything: it asks the business owner to approve sending a call link. Never share any link yourself.',
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string', description: 'One line: what the lead is interested in and why a call helps' } },
    },
    handler: async (args, ctx) => {
      const organizationId = await resolveOrgIdFromClient(ctx.clientId);
      const { requestCallLinkApproval } = await import('../../services/salesCaller.service.js');
      const r = await requestCallLinkApproval({ organizationId, clientId: ctx.clientId, reason: args.reason || 'Interested on WhatsApp', agent: 'whatsapp' });
      return {
        content: r.alreadyPending
          ? 'A call has already been requested for this lead and is waiting for the team. Keep helping them by text; do not mention links.'
          : 'The team has been asked to set up a quick call. Tell the lead warmly that our team will share a call link with them shortly, and keep helping them by text meanwhile. Do not send or invent any link, and do not promise an exact time.',
      };
    },
  },
  {
    name: 'request_human_handoff',
    description:
      'Call this when the conversation requires a legal commitment, custom pricing outside standard offerings, a contract, refund, or legal matter, or any other high-risk decision you should not make on your own. Hands the conversation off to a human team member — do not continue negotiating after calling this.',
    parameters: {
      type: 'object',
      properties: { reason: { type: 'string', description: 'Brief reason a human needs to take over' } },
    },
    handler: async (args, ctx) => {
      const handedOff = await requestHumanHandoff(
        { id: ctx.conversationId },
        ctx.clientId,
        args.reason || 'requires human judgment'
      );
      return {
        content: handedOff
          ? 'A team member has been notified and will take over shortly. Let the lead know someone will follow up — do not attempt to answer their request yourself.'
          : 'This conversation was already handed off to a human.',
      };
    },
  },
];

export function getWhatsAppToolHandler(name) {
  return whatsappTools.find((t) => t.name === name) || null;
}

// Same Ollama/OpenAI-shaped {type:'function', function:{...}} wrapper
// ai-engine/tools/index.js#getToolDefinitionsForProvider() produces —
// gemini.provider.js already knows how to translate this shape, no
// second translation layer needed for this smaller, separate list.
export function getWhatsAppToolDefinitions() {
  return whatsappTools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}
