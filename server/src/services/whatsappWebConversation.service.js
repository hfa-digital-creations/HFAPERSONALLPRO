import { query } from '../config/db.js';
import { sendMessage, sendMediaMessage } from './whatsappWeb.service.js';
import { runWhatsAppOrchestratorTurn } from '../ai-engine/whatsappOrchestrator.js';
import { getWhatsappAutonomyMode, getQuotationSendMode } from './workspaceSettings.service.js';
import { requestHumanHandoff } from './humanHandoff.service.js';
import { getIo } from '../sockets/index.js';
import { getAiProvider } from '../ai-engine/index.js';
import { getObjectBuffer } from './storage.service.js';
import { extractUrls, checkUrlSafety } from './linkSafety.service.js';
import { resolveOrgIdFromClient } from './permissions.service.js';
import { hasCredits, consumeCredit } from './chatbotCredits.service.js';

// Replaces whatsappConversation.service.js (deleted along with the
// official Meta Cloud API integration) — same conversation-automation
// shape (deterministic handoff pre-check -> AI turn -> autonomy-aware
// deliver), now driving whatsapp_web_chats/whatsapp_web_messages instead
// of whatsapp_conversations/whatsapp_messages, and calling
// whatsappWeb.service.js#sendMessage instead of the Graph API.
// "discount"/"lowest price"/"negotiate" deliberately removed — those are
// now handled automatically by the negotiate_quotation_price tool (a
// capped, one-time 2% discount) rather than forcing an immediate human
// handoff before the AI even gets a turn to use that tool.
const HANDOFF_KEYWORDS = /\b(contract|legal|lawsuit|sue|refund|chargeback|custom quote|cancel my)\b/i;

async function getRecentMessages(chatId, limit = 20) {
  const { rows } = await query(
    `SELECT sender_type, body, message_type, media_path, direction, created_at FROM whatsapp_web_messages
     WHERE chat_id = $1 ORDER BY created_at DESC LIMIT $2`,
    [chatId, limit]
  );
  return rows.reverse();
}

// Real WhatsApp voice notes/images arrive with body = null (no caption) —
// without this, the AI (and the deterministic keyword/link checks below)
// would see a blank message and have no idea what the lead actually
// sent. Only transcribes/describes the message this turn is reacting to,
// not the whole history — a full retroactive re-transcription on every
// turn would be an unbounded, ever-growing cost for no benefit once a
// message has already been reacted to once.
async function resolveEffectiveBody(message) {
  if (message.body) return message.body; // already has real text (or was already resolved)
  if (!message.media_path) return message.body;

  const provider = getAiProvider();
  if (provider.name !== 'gemini' || (message.message_type !== 'audio' && message.message_type !== 'image')) {
    return message.body;
  }

  try {
    const buffer = await getObjectBuffer(message.media_path);
    const base64 = buffer.toString('base64');
    const mimeType = message.message_type === 'audio' ? 'audio/ogg' : 'image/jpeg';
    if (message.message_type === 'audio') {
      const transcript = await provider.transcribeAudio(base64, mimeType);
      return transcript ? `[Voice message]: ${transcript}` : '[Voice message — no discernible speech]';
    }
    const description = await provider.describeImage(base64, mimeType);
    return description ? `[Image sent]: ${description}` : '[Image sent]';
  } catch (err) {
    console.error(`[whatsapp-web] failed to resolve ${message.message_type} content:`, err.message);
    return message.message_type === 'audio' ? '[Voice message — could not be processed]' : '[Image — could not be processed]';
  }
}

// Shared by the fully_autonomous path here, leadWelcome.service.js, and
// followUpCadence.service.js — the one place that decides "send now or
// draft for approval" so that decision is never duplicated. Unlike the
// old sendConversationReply, no template concept — whatsapp-web.js sends
// free text with no Meta approval step.
export async function deliverReply(chat, body) {
  const mode = await getWhatsappAutonomyMode();
  if (mode === 'fully_autonomous') {
    await sendMessage({ accountId: chat.whatsapp_web_account_id, chatId: chat.id, body, senderType: 'ai' });
  } else {
    const { rows } = await query(
      `INSERT INTO whatsapp_web_pending_actions (chat_id, drafted_body) VALUES ($1, $2) RETURNING *`,
      [chat.id, body]
    );
    getIo()?.emit('crm:whatsapp-web-draft', { draft: rows[0], chatId: chat.id });
  }
}

// Same "one shared chokepoint" role as deliverReply, for the quotation-
// PDF feature — called by quotationGenerator.service.js once a proposal
// has been generated and needs to actually reach the lead. Uses its own
// quotation_send_mode setting (not the general chat autonomy mode): a
// real priced document going out automatically is a materially bigger
// real-world consequence than an autonomous chat reply, so it's
// controlled separately and defaults conservative (manual_send).
export async function deliverQuotation(chatId, proposal) {
  const { rows } = await query(`SELECT * FROM whatsapp_web_chats WHERE id = $1`, [chatId]);
  const chat = rows[0];
  if (!chat) throw new Error('Chat not found for quotation delivery');

  const filename = `${proposal.title.replace(/[^a-z0-9]+/gi, '-').slice(0, 60)}.pdf`;
  const caption =
    Number(proposal.discount_percent) > 0
      ? `Here's your updated quotation with a ${proposal.discount_percent}% discount applied, ${proposal.title.replace(/^Quotation for /, '')}! Take a look and let us know if you have any questions. 😊`
      : `Here's your detailed quotation, ${proposal.title.replace(/^Quotation for /, '')}! Take a look and let us know if you have any questions. 😊`;
  const mode = await getQuotationSendMode();

  if (mode === 'auto_send') {
    await sendMediaMessage({
      accountId: chat.whatsapp_web_account_id,
      chatId: chat.id,
      objectKey: proposal.pdf_path,
      filename,
      mimeType: 'application/pdf',
      caption,
      senderType: 'ai',
    });
  } else {
    const { rows: draftRows } = await query(
      `INSERT INTO whatsapp_web_pending_actions (chat_id, drafted_body, media_path, media_filename, proposal_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [chat.id, caption, proposal.pdf_path, filename, proposal.id]
    );
    getIo()?.emit('crm:whatsapp-web-draft', { draft: draftRows[0], chatId: chat.id });
  }
}

// Called by whatsappWebInternal.controller.js#reportInboundMessage right
// after a real inbound message is recorded, only when the chat's contact
// is linked to a real CRM client (never for family/wrong-number/
// unlinked chats — same scoping Phase 62 already applied to CRM linking,
// now also gating AI auto-reply).
//
// One turn per chat at a time: the inbound webhook and the reply sweeper
// (jobs/whatsappReplySweep.job.js) both come through here, so a chat can
// never get two replies to the same message. A message that arrives while
// a turn is running is answered by one follow-up turn right after it.
const turnsInFlight = new Map(); // chatId -> { again: boolean }

export function isTurnInFlight(chatId) {
  return turnsInFlight.has(chatId);
}

export async function handleInboundTurn(chat, clientId) {
  const running = turnsInFlight.get(chat.id);
  if (running) {
    running.again = true;
    return;
  }
  const state = { again: false };
  turnsInFlight.set(chat.id, state);
  try {
    await runInboundTurn(chat, clientId);
    while (state.again) {
      state.again = false;
      const fresh = (await query(`SELECT * FROM whatsapp_web_chats WHERE id = $1`, [chat.id])).rows[0];
      const last = (await getRecentMessages(chat.id, 1)).at(-1);
      if (!fresh || last?.sender_type !== 'contact') break;
      await runInboundTurn(fresh, clientId);
    }
  } finally {
    turnsInFlight.delete(chat.id);
  }
}

async function runInboundTurn(chat, clientId) {
  if (chat.status !== 'bot_active') return; // pending_human/human_active/closed: AI stays out of it

  // Credit gate (spec section 10) — unlimited by default (see migration
  // 082); only a Super Admin-metered org with 0 remaining is actually
  // blocked here. Hands off to a human rather than leaving the lead with
  // no reply at all, matching this app's existing "notify staff, never
  // just go silent" stance for every other not-configured/exhausted case.
  const organizationId = await resolveOrgIdFromClient(clientId);
  {
    const { isAutomationOn } = await import('./automationSwitches.service.js');
    if (!(await isAutomationOn(organizationId, 'whatsapp_auto_reply'))) return; // switched off in Settings — the team replies by hand
  }
  if (!(await hasCredits(organizationId))) {
    const handedOff = await requestHumanHandoff(chat, clientId, 'this organization has run out of chatbot credits');
    if (handedOff) {
      await deliverReply(chat, "Thanks for reaching out — I've looped in a member of our team who'll follow up with you shortly!");
    }
    return;
  }

  const history = await getRecentMessages(chat.id);

  // The just-stored inbound message is always the last item in history
  // (recordInboundMessage runs before this is called). Resolved once
  // here (audio -> transcript, image -> description) so every check
  // below, and the AI itself, sees real text instead of a blank body.
  const lastIndex = history.length - 1;
  const lastMessage = history[lastIndex];
  if (lastMessage?.sender_type === 'contact') {
    lastMessage.body = await resolveEffectiveBody(lastMessage);
  }

  // Opt-out: "STOP" (or "don't message me") ends all AI messaging to this
  // number — do-not-contact list, lead marked unfit, chat closed — after
  // one short confirmation. A prospect replying at all is recorded for Lead Gen.
  if (lastMessage?.sender_type === 'contact') {
    const { handleProspectReply } = await import('./aiCompany/optOut.js');
    if (await handleProspectReply({ organizationId, clientId, chat, text: lastMessage.body })) {
      await deliverReply(chat, 'Okay, we won’t message you again. Sorry for the disturbance 🙏');
      return;
    }
  }

  // Deterministic link-safety pre-check, before any Gemini call — a
  // malicious/unsafe link gets an automatic warning reply, never a
  // normal AI turn that might casually engage with it. Silently skipped
  // (not a false "safe") when Safe Browsing isn't configured — see
  // linkSafety.service.js's own comment on why this never guesses.
  if (lastMessage?.sender_type === 'contact') {
    const urls = extractUrls(lastMessage.body);
    if (urls.length > 0) {
      try {
        const result = await checkUrlSafety(urls);
        if (result?.unsafe) {
          await deliverReply(
            chat,
            "⚠️ Heads up — the link you sent looks unsafe (it's been flagged for malware/phishing), so I haven't opened it. If you meant to send something else, feel free to resend!"
          );
          return; // skip the normal AI turn entirely for this message
        }
      } catch (err) {
        console.error('[whatsapp-web] link safety check failed:', err.message);
        // Falls through to a normal AI turn — a check-service outage must
        // never silently block the conversation.
      }
    }
  }

  // Deterministic pre-check, before any Gemini call.
  if (lastMessage?.sender_type === 'contact' && HANDOFF_KEYWORDS.test(lastMessage.body || '')) {
    const handedOff = await requestHumanHandoff(chat, clientId, "the message mentioned pricing/contract/legal terms that need a human's judgment");
    if (handedOff) {
      await deliverReply(chat, "Thanks for reaching out — I've looped in a member of our team who'll follow up with you shortly!");
    }
    return; // skip the AI turn entirely for this message either way
  }

  const { reply } = await runWhatsAppOrchestratorTurn({ clientId, conversationId: chat.id, history });
  if (!reply) return;

  // The AI may have called request_human_handoff mid-turn — its closing
  // reply still goes out via the normal path below either way.
  await deliverReply(chat, reply);

  // Only a real Gemini-generated reply consumes a credit — the
  // deterministic pre-checks above (link safety, handoff keywords) never
  // reach this line, since they return early with their own canned
  // reply and never call the AI at all.
  consumeCredit(organizationId, chat.id).catch((err) => console.error('[whatsapp-web] failed to record credit usage:', err.message));
}
