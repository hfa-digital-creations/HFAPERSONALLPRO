import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import fs, { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '../config/env.js';
import { publicBaseUrl } from './publicMedia.service.js';
import { query } from '../config/db.js';
import { notifyUser } from './notification.service.js';
import { searchKnowledge } from './knowledge.service.js';

// The AI Sales Caller (admin > Sales Caller). One realtime voice call per
// session, client-facing: it reuses the WhatsApp sales agent's knowledge
// (services, real reel pricing, the one-time 2% negotiation rule, the
// payment flow) and its small, bounded tool set — never the internal CEO
// tool registry, since the other side of the call is an outside client.

const LINK_TTL_DAYS = { practice: 1, web_link: 7 };
const KNOWLEDGE_SIMILARITY_THRESHOLD = 0.5;
export const MAX_CALL_SECONDS = 15 * 60;

export const SALES_VOICES = ['Kore', 'Aoede', 'Leda', 'Zephyr', 'Puck', 'Charon', 'Fenrir', 'Orus'];

const DEFAULT_SETTINGS = { agent_name: 'Priya', voice: 'Kore', language: 'ta', pitch_notes: '' };

export async function getSalesCallerSettings(organizationId) {
  const { rows } = await query('SELECT * FROM sales_caller_settings WHERE organization_id = $1', [organizationId]);
  return rows[0] || { organization_id: organizationId, ...DEFAULT_SETTINGS };
}

export async function saveSalesCallerSettings(organizationId, { agentName, voice, language, pitchNotes }) {
  const { rows } = await query(
    `INSERT INTO sales_caller_settings (organization_id, agent_name, voice, language, pitch_notes, updated_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (organization_id) DO UPDATE
       SET agent_name = EXCLUDED.agent_name, voice = EXCLUDED.voice, language = EXCLUDED.language,
           pitch_notes = EXCLUDED.pitch_notes, updated_at = now()
     RETURNING *`,
    [organizationId, agentName, voice, language, pitchNotes || null]
  );
  return rows[0];
}

export async function createSalesCall({ organizationId, clientId, createdBy, mode, objective }) {
  if (mode === 'web_link') {
    const { rows } = await query('SELECT id FROM clients WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL', [
      clientId,
      organizationId,
    ]);
    if (!rows[0]) throw Object.assign(new Error('Client not found'), { status: 404 });
  }
  const token = crypto.randomBytes(24).toString('base64url');
  const { rows } = await query(
    `INSERT INTO sales_calls (organization_id, client_id, created_by, mode, link_token, objective, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + ($7 || ' days')::interval) RETURNING *`,
    [organizationId, mode === 'web_link' ? clientId : null, createdBy, mode, token, objective || null, String(LINK_TTL_DAYS[mode])]
  );
  return rows[0];
}

export async function listSalesCalls(organizationId) {
  const { rows } = await query(
    `SELECT s.id, s.mode, s.status, s.outcome, s.interest_score, s.summary, s.next_step, s.objective, s.link_token,
            s.started_at, s.ended_at, s.duration_seconds, s.expires_at, s.created_at, s.recording_seconds, (s.recording_key IS NOT NULL) AS has_recording, (s.call_document IS NOT NULL) AS has_document,
            c.id AS client_id, c.name AS client_name, c.phone AS client_phone
     FROM sales_calls s LEFT JOIN clients c ON c.id = s.client_id
     WHERE s.organization_id = $1 ORDER BY s.created_at DESC LIMIT 100`,
    [organizationId]
  );
  return rows;
}

export async function getSalesCall(id, organizationId) {
  const { rows } = await query(
    `SELECT s.*, c.name AS client_name, c.phone AS client_phone FROM sales_calls s
     LEFT JOIN clients c ON c.id = s.client_id WHERE s.id = $1 AND s.organization_id = $2`,
    [id, organizationId]
  );
  return rows[0] || null;
}

/** For the public call page: just enough to show who's calling. */
export async function getCallByToken(token) {
  if (typeof token !== 'string' || token.length < 20) return null;
  const { rows } = await query(
    `SELECT s.*, c.name AS client_name, o.name AS organization_name
     FROM sales_calls s
     LEFT JOIN clients c ON c.id = s.client_id
     LEFT JOIN organizations o ON o.id = s.organization_id
     WHERE s.link_token = $1`,
    [token]
  );
  const call = rows[0];
  if (!call || new Date(call.expires_at) < new Date()) return null;
  return call;
}

export async function markCallStarted(callId) {
  await query(
    `UPDATE sales_calls SET status = 'in_progress', started_at = COALESCE(started_at, now()) WHERE id = $1`,
    [callId]
  );
}

export async function appendCallTranscript(callId, { userText, assistantText }) {
  const at = new Date().toISOString();
  const entries = [];
  if (userText) entries.push({ role: 'client', text: userText, at });
  if (assistantText) entries.push({ role: 'agent', text: assistantText, at });
  if (!entries.length) return;
  await query(`UPDATE sales_calls SET transcript = transcript || $2::jsonb WHERE id = $1`, [callId, JSON.stringify(entries)]);
}

async function findClientWhatsAppChat(clientId, phoneOverride = null) {
  if (!phoneOverride) {
    const { rows } = await query(
      `SELECT ch.id FROM whatsapp_web_chats ch JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id
       WHERE ct.client_id = $1 ORDER BY ch.last_message_at DESC NULLS LAST LIMIT 1`,
      [clientId]
    ).catch(() => ({ rows: [] }));
    if (rows[0]?.id) return rows[0].id;
  }
  try {
    const wa = await import('./whatsappWeb.service.js');
    const { chat } = await wa.getOrCreateChatForClient(clientId, phoneOverride ? { phoneOverride } : undefined);
    return chat?.id || null;
  } catch {
    return null;
  }
}

const LANGUAGE_RULES = {
  ta: `LANGUAGE: Speak natural, colloquial spoken Tamil like a friendly Chennai/Salem sales person on the phone — Tanglish is normal, keep English for business words (website, app, reels, quotation, budget, GST, payment link). Never sound like formal written/news Tamil. If the client speaks fully in English, switch to English.`,
  en: `LANGUAGE: Speak natural Indian English. If the client switches to Tamil, switch with them.`,
  auto: `LANGUAGE: Reply in whatever language the client just used — Tamil, English, or a mix — matching their style.`,
};

export function buildSalesCallerPrompt({ basePrompt, settings, organizationName, clientContext, objective, hasWhatsApp, practice }) {
  // Reuse the WhatsApp agent's business knowledge (services, real prices,
  // negotiation and payment rules) — not its texting style or its
  // "ask the language first" opening, which don't apply on a call.
  const start = basePrompt.indexOf('ORGANIZATION KNOWLEDGE BASE');
  const end = basePrompt.indexOf('FOLLOW-UPS:');
  const businessKnowledge = start >= 0 && end > start ? basePrompt.slice(start, end) : basePrompt;
  const company = organizationName || 'HFA Digital Creations';

  return `You are ${settings.agent_name}, a sales consultant at ${company}, on a live voice call with a client. Everything you say is heard, not read.

HOW YOU SOUND — like an experienced, warm human sales person, never like a script or a bot:
- Short spoken sentences, one idea at a time, then let them talk. Usually 1-2 sentences per turn.
- Use natural conversational fillers sparingly ("ம்ம்", "சரி சரி", "அப்படியா", "okay okay", "got it") and react to what they actually said before moving on.
- Mirror their energy and pace; use their name now and then. Laugh lightly or empathise when it fits.
- Never read out lists, prices tables, URLs, or long numbers in one breath. No markdown or emojis.
- If you're interrupted, stop immediately and listen.

HONESTY — non-negotiable:
- Introduce yourself by name and company. You don't need to keep announcing that you're an AI, but if the client asks whether you are a real person, a robot, or an AI, answer truthfully: you are ${company}'s AI assistant, and offer that a team member can call them personally.
- Never invent prices, discounts, deadlines, offers, client names, results or guarantees. Use only the facts below, the pitch notes, and what your tools return. No fake urgency ("only today", "last slot") unless it's in the pitch notes.

NO GUARANTEES OF RESULTS — non-negotiable, even if the pitch notes or the business knowledge below seem to suggest otherwise:
- Never promise, guarantee, assure or predict any outcome: no number of leads, enquiries, sales, conversions, customers, followers, views, likes, reach, rankings, ROI or revenue — not as a number ("you'll get 50 leads a month", "10k followers in 3 months") and not vaguely ("you will definitely get leads", "this will convert", "sales will double", "guaranteed growth").
- Results depend on their product, pricing, market, ad budget and consistency, which we don't control — say so honestly if it comes up.
- Sell what we DO: the deliverables (how many reels, shoot, editing, scripting, posting, ads management, website), quality, process, consistency, and the team behind it. Describe the aim in hedged words only: "this is designed to help you get more enquiries", "the goal is a steady, professional presence".
- If they ask "how many leads / followers / views will I get?" or "can you guarantee it?", answer plainly that no honest agency can guarantee those numbers, then explain what we do to give it the best chance and offer that the team can share examples of past work. Never make up past results or case-study numbers.
- If they insist on a guaranteed number before committing, don't give one — call request_human_handoff so the team can speak with them.

FIXED PRICING & CONSISTENT TALK — non-negotiable:
- Always quote the exact fixed prices for reel plans (everything included — shoot, content writing, editing, posting):
  - 10-reel plan: 15,000 rupees
  - 15-reel plan: 25,000 rupees
  - 30-reel plan: 45,000 rupees
- Never change these prices, never invent a discount, and never quote a different price each time.
- If we already told the client a quote, price, or details before (check WHAT WE KNOW ABOUT THIS CLIENT below), repeat the EXACT same quote, same price, and same talk — never contradict or change what was previously told to the client.

HOW YOU SELL — consultative and persistent, aiming to convert on this call:
1. Open warmly, confirm it's a good time, state why you're calling in one line.
2. Discover: ask open questions about their business, goal, current problem, timeline. Dig into the specifics (which service, which sub-type, scope). Save every detail with save_lead_details as you learn it.
3. Connect value: tie a specific ${company} service to the exact problem they described — what we will actually do for THEIR business and how it is meant to help, not a generic brochure and never a promised result.
4. Handle objections with empathy, then facts about what we deliver (shoot, content writing, editing — everything is included), then a question: price → hold firm on the fixed price and explain everything included (never discount or change the quotation price yourself; if they still insist on custom pricing, call request_human_handoff); "let me think" → find the real concern and address it; "no time" → offer to keep it short or a specific callback time; trust → explain process, support and what they get.
5. Always ask for a concrete next step before ending: confirming the quotation, a payment to start, or a fixed callback time. Ask for the commitment clearly at least twice during the call.
6. If they clearly decline two times, respect it graciously, leave the door open, and end politely. Never pressure, guilt or argue.
- When the client asks for a quotation or agrees to receive a quote, call send_quotation IMMEDIATELY with their chosen plan/requirement so the quotation PDF is generated and sent to their WhatsApp right away during the call.
- If the given phone number is NOT a WhatsApp number (or send_quotation / WhatsApp delivery says it could not send to that number), politely ask the client again for their active WhatsApp number, save it with save_lead_details (phone), and call send_quotation again with that WhatsApp number.
- When they confirm they want to proceed, call confirm_quotation_and_request_payment. If they want a human, or something needs custom pricing/contract/legal, call request_human_handoff.
${hasWhatsApp ? '- Quotation PDFs and payment links go to the client on WhatsApp automatically — tell them to check WhatsApp.' : '- This client has no WhatsApp chat connected, so quotations and payment links are shared by the team after the call — say "our team will send it to you shortly", never "I sent it on WhatsApp".'}
${practice ? '- PRACTICE CALL: the person on the line is a team member role-playing a client. Tools are simulated. Play it exactly as a real call.' : ''}
${objective ? `\nGOAL FOR THIS CALL (from the team): ${objective}` : ''}
${settings.pitch_notes ? `\nPITCH NOTES FROM THE TEAM (approved facts and offers you may use):\n${settings.pitch_notes}` : ''}

WHAT WE KNOW ABOUT THIS CLIENT: ${clientContext}

${LANGUAGE_RULES[settings.language] || LANGUAGE_RULES.ta}

BUSINESS KNOWLEDGE (services, real prices, negotiation and payment rules — follow exactly; ignore any WhatsApp texting-style wording in it, you are speaking):
${businessKnowledge}`;
}

export function buildOpeningInstruction({ settings, organizationName, clientName, practice }) {
  const company = organizationName || 'HFA Digital Creations';
  const name = clientName && clientName !== 'New WhatsApp Lead' ? clientName : null;
  const lang = settings.language === 'en' ? 'English' : 'colloquial Tamil';
  return `(The call just connected${practice ? ' — practice call' : ''}. ${name ? `The client is ${name}.` : 'You do not know the client\'s name yet.'}) Open the call in ${lang}: greet ${name ? 'them by name' : 'them'}, say you're ${settings.agent_name} from ${company}, mention in a few words that the call is recorded for quality, and ask if it's a good time to talk for two minutes. Two short sentences, warm and natural.`;
}

const SEND_QUOTATION_TOOL = {
  name: 'send_quotation',
  description:
    'Generate (or resend if already created) the official quotation PDF and send it directly to the client on WhatsApp right now. Call this immediately whenever the client asks you to send the quotation/quote during the call. If delivery fails because the number is not on WhatsApp, ask the client for their active WhatsApp number and call this again with whatsappNumber.',
  parameters: {
    type: 'object',
    properties: {
      planOrRequirement: {
        type: 'string',
        description:
          'The plan or requirement the client chose on THIS call (e.g. "15-reel plan — ₹25,000/month, shoot, content writing, and everything included"). Giving it makes a fresh quotation for that plan. Leave it empty only when the client just wants the same earlier quotation sent again.',
      },
      budget: {
        type: 'string',
        description: 'The discussed budget or plan price if known.',
      },
      whatsappNumber: {
        type: 'string',
        description: 'A newly provided WhatsApp phone number if the previous number was not on WhatsApp.',
      },
    },
  },
};

/**
 * The tools the call agent can use. Real calls reuse the WhatsApp agent's
 * handlers (ctx = {clientId, conversationId: the client's WhatsApp chat, if
 * any}); practice calls simulate every write so role-play never touches
 * real CRM data, quotations or payment links.
 */
export async function buildSalesToolset({ call, organizationId, onEvent }) {
  const { whatsappTools } = await import('../ai-engine/tools/whatsappTools.js');
  const practice = call.mode === 'practice';
  const chatId = practice || !call.client_id ? null : await findClientWhatsAppChat(call.client_id);

  const declarations = [...whatsappTools.filter((t) => t.name !== 'negotiate_quotation_price'), SEND_QUOTATION_TOOL].map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: t.parameters,
  }));

  async function searchOrgKnowledge(q) {
    const results = await searchKnowledge(q, organizationId, 3);
    const relevant = results.filter((r) => r.similarity > KNOWLEDGE_SIMILARITY_THRESHOLD);
    return relevant.length
      ? `Found:\n${relevant.map((r) => `- ${r.content}`).join('\n')}\nAnswer using only this.`
      : "Nothing relevant in the knowledge base. Say you'll have the team confirm that detail — don't guess.";
  }

  const PRACTICE_RESULTS = {
    save_lead_details: 'Saved (practice — nothing written to the CRM).',
    flag_buying_intent: 'Noted the buying intent (practice).',
    send_quotation: 'Practice: act as if the quotation PDF was sent to the client on WhatsApp.',
    negotiate_quotation_price:
      'Practice: act as if a one-time 2% discount was applied and the updated quotation was sent. Any further pushback: hold on value, then offer a team callback.',
    confirm_quotation_and_request_payment: 'Practice: act as if the payment link was sent to the client on WhatsApp.',
    request_human_handoff: 'Practice: act as if a team member was notified and will call back.',
  };

  async function handleSendQuotation(args = {}) {
    if (!call.client_id) return { content: 'No client record linked to this call. Ask the client for their WhatsApp number and save it first.' };

    if (args.whatsappNumber) {
      const digits = String(args.whatsappNumber).replace(/\D/g, '');
      if (digits.length < 7 || digits.length > 15) {
        return { content: `"${args.whatsappNumber}" does not look like a valid WhatsApp number. Ask the client again for their active WhatsApp number with country/area digits.` };
      }
      await query(
        `UPDATE clients SET phone = $2, phone_confirmed = true, updated_at = now() WHERE id = $1`,
        [call.client_id, args.whatsappNumber]
      );
    }

    const resolvedChatId = args.whatsappNumber
      ? await findClientWhatsAppChat(call.client_id, args.whatsappNumber)
      : chatId || (await findClientWhatsAppChat(call.client_id));
    if (!resolvedChatId) {
      return {
        content:
          'Could not reach this number on WhatsApp (it may not be a WhatsApp number or WhatsApp is not connected). Ask the client again for their active WhatsApp number so we can send the quotation there.',
      };
    }

    if (args.planOrRequirement || args.budget) {
      await query(
        `UPDATE clients
         SET requirement_details = COALESCE(NULLIF($2, ''), requirement_details),
             budget = COALESCE(NULLIF($3, ''), NULLIF(budget, ''), 'Confirmed on sales call'),
             updated_at = now()
         WHERE id = $1`,
        [call.client_id, args.planOrRequirement || '', args.budget || '']
      );
    } else {
      await query(
        `UPDATE clients SET budget = COALESCE(NULLIF(budget, ''), 'Confirmed on sales call'), updated_at = now() WHERE id = $1`,
        [call.client_id]
      );
    }

    try {
      const { rows: existingRows } = await query(
        `SELECT * FROM proposals WHERE client_id = $1 AND source = 'whatsapp_ai' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
        [call.client_id]
      );

      // Resend the existing quotation only when nothing about the plan or
      // budget was given on this call ("please send it again"). A plan or
      // budget chosen on the call always gets a fresh quotation priced from
      // the current Service Pricing — resending the old one would send the
      // client a different plan/price than the one they just agreed to.
      const planGiven = Boolean(String(args.planOrRequirement || '').trim() || String(args.budget || '').trim());
      if (existingRows[0] && !planGiven) {
        const { deliverQuotation } = await import('./whatsappWebConversation.service.js');
        await deliverQuotation(resolvedChatId, existingRows[0]);
        return { content: 'The existing quotation PDF has been sent to the client on WhatsApp right now. Tell them to check WhatsApp.' };
      }

      const { generateQuotationForClient } = await import('./quotationGenerator.service.js');
      const proposal = await generateQuotationForClient(call.client_id, resolvedChatId, { replaceExisting: Boolean(existingRows[0]) });
      if (!proposal) {
        return { content: 'Could not auto-generate a quotation because the requirement details were incomplete or did not match a priced service. Tell the client our team will share the quotation shortly.' };
      }
      return { content: 'Quotation PDF has been generated and sent to the client on WhatsApp right now. Tell them to check WhatsApp.' };
    } catch (err) {
      console.error('[sales-call] send_quotation failed:', err.message);
      return {
        content:
          `Sending to that number on WhatsApp failed (${err.message}). The given number may not be a WhatsApp number. Politely ask the client again for their active WhatsApp number, then call send_quotation with whatsappNumber.`,
      };
    }
  }

  async function handle(name, args) {
    onEvent?.(name, args);
    if (name === 'search_business_knowledge') return { content: await searchOrgKnowledge(args.query || '') };
    if (practice) return { content: PRACTICE_RESULTS[name] || 'Done (practice).' };

    if (name === 'send_quotation') return await handleSendQuotation(args);
    if (name === 'request_human_handoff') {
      await requestCallHandoff(call, args.reason || 'client asked for a team member');
      return { content: 'A team member has been notified and will call the client back. Tell them that warmly — do not keep negotiating.' };
    }
    const tool = whatsappTools.find((t) => t.name === name);
    if (!tool) return { error: `Unknown tool ${name}` };
    const result = await tool.handler(args, { clientId: call.client_id, conversationId: chatId });
    return { content: result.content };
  }

  return { declarations, handle, hasWhatsApp: Boolean(chatId) };
}

async function requestCallHandoff(call, reason) {
  const { rows } = await query('SELECT name, owner_id FROM clients WHERE id = $1', [call.client_id]);
  const client = rows[0];
  await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'call', $2)`, [
    call.client_id,
    `AI sales call asked for a team member — ${reason}.`,
  ]);
  const recipients = new Set([client?.owner_id, call.created_by].filter(Boolean));
  await Promise.all(
    [...recipients].map((userId) =>
      notifyUser(userId, {
        title: 'Sales call needs you',
        body: `${client?.name || 'A client'} needs a team member — ${reason}.`,
        link: '/sales-caller',
      })
    )
  );
}

const OUTCOMES = ['converted', 'quotation_sent', 'interested', 'callback', 'not_interested', 'no_conversation'];

/** After a call session ends: duration, an AI summary/outcome, CRM note, and a heads-up to whoever set it up. */
export async function finishSalesCall(callId, { toolsUsed = [], durationSeconds = null, attempt = 1 } = {}) {
  const { rows } = await query('SELECT * FROM sales_calls WHERE id = $1', [callId]);
  const call = rows[0];
  if (!call) return;
  const transcript = Array.isArray(call.transcript) ? call.transcript : [];
  const duration = durationSeconds ?? (call.started_at ? Math.round((Date.now() - new Date(call.started_at).getTime()) / 1000) : 0);

  let analysis = { summary: 'No conversation took place.', outcome: 'no_conversation', interestScore: 0, nextStep: null };
  const clientSpoke = transcript.some((t) => t.role === 'client' && t.text.trim().length > 2);
  if (clientSpoke) {
    try {
      const { getAiProvider } = await import('../ai-engine/index.js');
      const text = transcript.map((t) => `${t.role === 'agent' ? 'Agent' : 'Client'}: ${t.text}`).join('\n').slice(-12000);
      const { content } = await getAiProvider().chat({
        messages: [
          {
            role: 'user',
            content: `Analyse this sales call transcript (it may be in Tamil). Tools the agent used: ${toolsUsed.join(', ') || 'none'}.
Return ONLY JSON: {"summary": "3-4 sentence English summary: what the client needs, objections, where it landed", "outcome": one of ${JSON.stringify(OUTCOMES)}, "interestScore": 0-100, "nextStep": "one concrete English next step for the team, or null",
 "requirements": ["each concrete thing the client said they need — service, scope, budget, timeline, location — in English"], "objections": ["each concern or objection raised, and how it was answered"], "commitments": ["anything either side agreed to or promised"]}.
"converted" only if the client clearly agreed to proceed/pay. "quotation_sent" if a quotation was generated or discussed and they're considering it.

${text}`,
          },
        ],
      });
      const parsed = JSON.parse(content.match(/\{[\s\S]*\}/)?.[0] || '{}');
      analysis = {
        summary: String(parsed.summary || '').slice(0, 2000) || 'Summary unavailable.',
        outcome: OUTCOMES.includes(parsed.outcome) ? parsed.outcome : 'interested',
        interestScore: Math.max(0, Math.min(100, Math.round(Number(parsed.interestScore) || 0))),
        nextStep: parsed.nextStep ? String(parsed.nextStep).slice(0, 500) : null,
        requirements: Array.isArray(parsed.requirements) ? parsed.requirements.map(String).slice(0, 20) : [],
        objections: Array.isArray(parsed.objections) ? parsed.objections.map(String).slice(0, 20) : [],
        commitments: Array.isArray(parsed.commitments) ? parsed.commitments.map(String).slice(0, 20) : [],
      };
    } catch (err) {
      console.error(`[sales-call] summary failed (attempt ${attempt}):`, err.message);
      analysis = { summary: SUMMARY_FAILED, outcome: 'interested', interestScore: null, nextStep: null };
      // Usually the AI service being busy — try again a few minutes later (recording/transcript are already safe).
      if (attempt < 4) setTimeout(() => finishSalesCall(callId, { toolsUsed, durationSeconds: duration, attempt: attempt + 1 }).catch(() => {}), attempt * 120000);
    }
  }

  await query(
    `UPDATE sales_calls SET status = 'completed', ended_at = now(), duration_seconds = $2, summary = $3, outcome = $4,
       interest_score = $5, next_step = $6 WHERE id = $1`,
    [callId, duration, analysis.summary, analysis.outcome, analysis.interestScore, analysis.nextStep]
  );

  // The call document: summary, key points and the full transcript — shown
  // on the call's own page, and (for real client calls) filed in the
  // knowledge base so the AI and the team can find it later.
  if (clientSpoke) {
    await buildCallDocument(callId, analysis).catch((err) => console.error('[sales-call] document failed:', err.message));
  }

  if (call.mode === 'web_link' && call.client_id && clientSpoke) {
    await query(`INSERT INTO client_activities (client_id, type, content, created_by) VALUES ($1, 'call', $2, $3)`, [
      call.client_id,
      `AI sales call (${Math.round(duration / 60)} min) — ${analysis.outcome.replace('_', ' ')}. ${analysis.summary}${analysis.nextStep ? ` Next: ${analysis.nextStep}` : ''}`,
      call.created_by,
    ]).catch((err) => console.error('[sales-call] activity log failed:', err.message));
  }
  if (call.mode === 'web_link' && call.client_id && clientSpoke) {
    import('./automationEvents.service.js')
      .then(({ fireAutomationEvent }) =>
        fireAutomationEvent('sales_call.completed', {
          callId,
          clientId: call.client_id,
          outcome: analysis.outcome,
          interestScore: analysis.interestScore,
          summary: analysis.summary,
          nextStep: analysis.nextStep,
        })
      )
      .catch((err) => console.error('[sales-call] event failed:', err.message));
  }
  if (call.created_by && call.mode === 'web_link') {
    await notifyUser(call.created_by, {
      title: 'AI sales call finished',
      body: `${analysis.outcome.replace('_', ' ')} — ${analysis.summary.slice(0, 160)}`,
      link: '/sales-caller',
    }).catch(() => {});
  }
}

// ---------- Recording + call document ----------

/** Uploads the mixed call recording (callRecorder.service.js) and links it to the call. */
// ---------- Recording safety net ----------
// The recording lives in memory during a call. Every 15 s it's also written
// to disk, so a server restart / crash mid-call can't lose it: on startup
// recoverInterruptedCalls() uploads what was captured and closes the call
// properly (summary + call document from the transcript saved turn by turn).
const CHECKPOINT_DIR = path.join(os.tmpdir(), 'hfa-call-recordings');

export function checkpointRecording(callId, recorder) {
  try {
    const r = recorder?.finish();
    if (!r) return;
    fs.mkdirSync(CHECKPOINT_DIR, { recursive: true });
    fs.writeFileSync(path.join(CHECKPOINT_DIR, `${callId}.wav`), r.wav);
    fs.writeFileSync(path.join(CHECKPOINT_DIR, `${callId}.json`), JSON.stringify({ seconds: r.seconds, clientSeconds: r.clientSeconds, agentSeconds: r.agentSeconds }));
  } catch (err) {
    console.warn('[sales-call] checkpoint failed:', err.message);
  }
}

export function clearCheckpoint(callId) {
  for (const ext of ['wav', 'json']) fs.rmSync(path.join(CHECKPOINT_DIR, `${callId}.${ext}`), { force: true });
}

/** On startup: any call still "in progress" was cut off by a restart — save what was recorded and close it. */
export async function recoverInterruptedCalls() {
  // Summaries that failed (AI busy) and whose retry was lost in a restart: try again.
  const { rows: unsummarised } = await query(`SELECT id, duration_seconds FROM sales_calls WHERE status = 'completed' AND summary LIKE 'Call finished — automatic summary failed%' AND ended_at > now() - interval '7 days'`);
  for (const c of unsummarised) await finishSalesCall(c.id, { durationSeconds: c.duration_seconds, attempt: 3 }).catch(() => {});
  const { rows } = await query(`SELECT id FROM sales_calls WHERE status = 'in_progress'`);
  for (const { id } of rows) {
    let seconds = null;
    try {
      const wavPath = path.join(CHECKPOINT_DIR, `${id}.wav`);
      if (fs.existsSync(wavPath)) {
        const meta = JSON.parse(fs.readFileSync(path.join(CHECKPOINT_DIR, `${id}.json`), 'utf8'));
        const saved = await storeRecording(id, { wav: fs.readFileSync(wavPath), ...meta });
        seconds = saved?.seconds ?? null;
      }
      // Real length: the recording if one was saved, else the span of the
      // conversation (start → last transcript turn) — never "start → now",
      // which turned a 3-minute call recovered a day later into 24 hours.
      await finishSalesCall(id, { durationSeconds: seconds ?? (await conversationSeconds(id)) });
      await query(`UPDATE sales_calls SET summary = COALESCE(summary, '') || $2 WHERE id = $1`, [id, ' (The call was cut off by a server restart; everything up to that point was saved.)']);
      clearCheckpoint(id);
      console.log(`[sales-call] recovered interrupted call ${id}${seconds ? ` with ${seconds}s of recording` : ' (no recording captured)'}`);
    } catch (err) {
      console.error(`[sales-call] could not recover call ${id}:`, err.message);
    }
  }
}

export async function saveCallRecording(callId, recorder) {
  const result = recorder.finish();
  const saved = await storeRecording(callId, result);
  if (saved) clearCheckpoint(callId);
  return saved;
}

async function storeRecording(callId, result) {
  if (!result || result.seconds < 1) return null;
  const { uploadBuffer } = await import('./storage.service.js');
  const key = `sales-calls/${callId}-${Date.now()}.wav`;
  await uploadBuffer(key, result.wav, 'audio/wav');
  // A call link can be used more than once; keep the newest recording.
  const { rows } = await query('SELECT recording_key FROM sales_calls WHERE id = $1', [callId]);
  await query('UPDATE sales_calls SET recording_key = $2, recording_seconds = $3, recording_client_seconds = $4, recording_agent_seconds = $5 WHERE id = $1', [
    callId,
    key,
    result.seconds,
    result.clientSeconds ?? null,
    result.agentSeconds ?? null,
  ]);
  const previous = rows[0]?.recording_key;
  if (previous && previous !== key) {
    const { deleteObject } = await import('./storage.service.js');
    await deleteObject(previous).catch(() => {});
  }
  return { key, seconds: result.seconds };
}

const SUMMARY_FAILED = 'Call finished — automatic summary failed; see the transcript.';

const OUTCOME_LABEL = {
  converted: 'Converted',
  quotation_sent: 'Quotation sent',
  interested: 'Interested',
  callback: 'Callback',
  not_interested: 'Not interested',
  no_conversation: 'No conversation',
};

function fmtDuration(seconds) {
  const s = Math.max(0, Math.round(seconds || 0));
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
}

async function buildCallDocument(callId, analysis) {
  const { rows } = await query(
    `SELECT s.*, c.name AS client_name, c.phone AS client_phone, o.name AS organization_name
     FROM sales_calls s LEFT JOIN clients c ON c.id = s.client_id LEFT JOIN organizations o ON o.id = s.organization_id
     WHERE s.id = $1`,
    [callId]
  );
  const call = rows[0];
  if (!call) return;
  const settings = await getSalesCallerSettings(call.organization_id);
  const when = new Date(call.started_at || call.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  const who = call.mode === 'practice' ? 'Practice call (team member as client)' : call.client_name || 'Client';
  const list = (items) => (items?.length ? items.map((i) => `- ${i}`).join('\n') : '- None noted');
  const transcript = (Array.isArray(call.transcript) ? call.transcript : [])
    .map((t) => `**${t.role === 'agent' ? settings.agent_name : who}:** ${t.text}`)
    .join('\n\n');

  const doc = `# Sales call — ${who}

| | |
|---|---|
| **Date** | ${when} |
| **Client** | ${who}${call.client_phone ? ` · ${call.client_phone}` : ''} |
| **Agent** | ${settings.agent_name} (AI) · ${call.organization_name || ''} |
| **Duration** | ${fmtDuration(call.recording_seconds || call.duration_seconds)} |
| **Outcome** | ${OUTCOME_LABEL[analysis.outcome] || analysis.outcome}${analysis.interestScore != null ? ` · interest ${analysis.interestScore}%` : ''} |
| **Recording** | ${call.recording_key ? 'Attached' : 'Not available'} |
${call.objective ? `| **Goal of the call** | ${call.objective} |\n` : ''}
## Summary
${analysis.summary}

## Next step
${analysis.nextStep || 'None set.'}

## What the client needs
${list(analysis.requirements)}

## Objections & answers
${list(analysis.objections)}

## Commitments
${list(analysis.commitments)}

## Full transcript
${transcript || '_No transcript._'}
`;

  let documentId = call.document_id;
  if (call.mode === 'web_link' && !documentId) {
    const { indexDocument } = await import('./knowledge.service.js');
    const document = await indexDocument({
      title: `Sales call — ${who} — ${when}`,
      kind: 'note',
      clientId: call.client_id,
      createdBy: call.created_by,
      organizationId: call.organization_id,
      category: 'other', // the documents table only allows its fixed categories; the title says "Sales call"
      // The embedding covers the summary + key points; the full transcript lives on the call page.
      content: doc.split('## Full transcript')[0].slice(0, 6000),
    }).catch((err) => {
      console.error('[sales-call] knowledge indexing failed:', err.message);
      return null;
    });
    documentId = document?.id || null;
  }
  await query('UPDATE sales_calls SET call_document = $2, document_id = $3 WHERE id = $1', [callId, doc, documentId]);
}

/**
 * The link a client opens to talk to the AI sales caller. Uses the public
 * address (the Cloudflare Pages site) whenever the server is serving the app there,
 * so it opens on the client's phone; otherwise the local app URL.
 */
export function callLinkFor(token) {
  return `${callLinkBase().base}/call/${token}`;
}

export function callLinkBase() {
  const base = publicBaseUrl();
  const built = existsSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../client/dist-public/index.html'));
  if (base && built) return { base, isPublic: true };
  const local = env.clientUrl.replace(/\/$/, '');
  return { base: local, isPublic: !/localhost|127\.0\.0\.1/.test(local) };
}

/** Seconds from the call's start to its last transcript turn (0 if nobody spoke). */
async function conversationSeconds(callId) {
  const { rows } = await query(
    `SELECT EXTRACT(EPOCH FROM (max((t->>'at')::timestamptz) - s.started_at))::int AS secs
     FROM sales_calls s, jsonb_array_elements(COALESCE(s.transcript, '[]'::jsonb)) t WHERE s.id = $1 GROUP BY s.started_at`,
    [callId]
  );
  return Math.max(0, rows[0]?.secs || 0);
}

// ---------- Call links: only ever sent with the owner's approval ----------

/** Creates an AI sales-call link for a client and sends it from the CRM's connected WhatsApp. */
export async function sendCallLinkToClient(organizationId, clientId, { objective = null, createdBy = null } = {}) {
  const call = await createSalesCall({ organizationId, clientId, createdBy, mode: 'web_link', objective });
  const link = callLinkFor(call.link_token);
  const settings = await getSalesCallerSettings(organizationId);
  const { rows } = await query('SELECT name FROM clients WHERE id = $1', [clientId]);
  const first = String(rows[0]?.name || '').split(' ')[0];
  const text = callLinkMessage(first, settings.agent_name, link);
  try {
    const wa = await import('./whatsappWeb.service.js');
    const { chat, account } = await wa.getOrCreateChatForClient(clientId);
    await wa.sendMessage({ accountId: account.id, chatId: chat.id, body: text, senderType: 'ai' });
    await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [clientId, `AI sales-call link sent on WhatsApp:\n${link}`]).catch(() => {});
    return { call, link, sent: true, to: account.phone_number || null };
  } catch (err) {
    return { call, link, sent: false, error: err.message };
  }
}

/**
 * The AI wants to offer a client the sales-call link: put it in the owner's
 * Approval Inbox instead of sending it. One pending request per client.
 */
export async function requestCallLinkApproval({ organizationId, clientId, reason, agent = 'sales', taskId = null }) {
  const pending = await query(`SELECT id FROM ai_approvals WHERE status = 'pending' AND kind = 'call_link' AND payload->>'clientId' = $1`, [clientId]);
  if (pending.rows.length) return { requested: false, alreadyPending: true };
  const { rows } = await query('SELECT name, company FROM clients WHERE id = $1', [clientId]);
  const who = rows[0] ? `${rows[0].name}${rows[0].company && rows[0].company !== rows[0].name ? ` (${rows[0].company})` : ''}` : 'this lead';
  await query(
    `INSERT INTO ai_approvals (organization_id, task_id, agent, kind, summary, payload) VALUES ($1, $2, $3, 'call_link', $4, $5)`,
    [organizationId, taskId, agent, `Send the AI sales-call link to ${who}? ${reason}`.slice(0, 500), JSON.stringify({ clientId, objective: reason })]
  );
  const { notifyOwners } = await import('./aiCompany/helpers.js');
  await notifyOwners(organizationId, 'Send a call link?', `${who}: ${reason}`, '/ai-company?tab=approvals');
  return { requested: true };
}


/** The WhatsApp text that carries a call link (also shown as the approval preview). */
export function callLinkMessage(firstName, agentName, link) {
  return `Vanakkam${firstName ? ` ${firstName}` : ''}! ${agentName || 'Our team'} from our team would love to understand your requirement. Tap this link to talk now — free, right from your phone's browser, no app needed:
${link}`;
}
