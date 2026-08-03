import { z } from 'zod';
import { query } from '../config/db.js';
import {
  updateAccountStatus,
  getOrCreateContact,
  getOrCreateChat,
  recordInboundMessage,
} from '../services/whatsappWeb.service.js';
import { handleInboundTurn } from '../services/whatsappWebConversation.service.js';
import { generateLeadInsights } from '../services/aiLeadInsights.service.js';
import { notifyUser } from '../services/notification.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Everything here is called by the standalone whatsapp-web-service
// (Puppeteer/Chromium process), never by a browser — gated by
// requireServiceKey at the route level, not requireAuth. The Puppeteer
// service has zero business logic of its own; every one of these calls
// maps directly onto a whatsappWeb.service.js function, which is the
// only place that writes whatsapp_web_* tables, so there's exactly one
// write path regardless of whether it's triggered by an inbound event
// like this or a user action from whatsappWeb.controller.js.

export const reportQrCode = asyncHandler(async (req, res) => {
  const { qrCode } = z.object({ qrCode: z.string().min(1) }).parse(req.body);
  const account = await updateAccountStatus(req.params.id, 'qr_pending', { qrCode });
  res.json({ account });
});

export const reportPairingCode = asyncHandler(async (req, res) => {
  const { pairingCode } = z.object({ pairingCode: z.string().min(1) }).parse(req.body);
  const account = await updateAccountStatus(req.params.id, 'qr_pending', { pairingCode });
  res.json({ account });
});

export const reportReady = asyncHandler(async (req, res) => {
  const { phoneNumber } = z.object({ phoneNumber: z.string().min(1) }).parse(req.body);
  const account = await updateAccountStatus(req.params.id, 'connected', { phoneNumber });
  res.json({ account });
});

export const reportDisconnected = asyncHandler(async (req, res) => {
  const { reason } = z.object({ reason: z.string().nullish() }).parse(req.body);
  const account = await updateAccountStatus(req.params.id, 'disconnected');

  // reason === 'LOGOUT' only happens from our own deleteAccount ->
  // /logout flow (a deliberate "Remove" click the user already knows
  // about) — everything else is WhatsApp ending the session on its own
  // (unlinked from the phone, session conflict, QR never scanned in
  // time), which is exactly the "you need to reconnect" case worth
  // surfacing. account is null if the row was already deleted (same
  // deliberate-removal path racing this callback) — nothing to notify
  // about either way.
  if (account && reason !== 'LOGOUT' && account.created_by) {
    await notifyUser(account.created_by, {
      title: 'WhatsApp got logged out',
      body: `"${account.label}"${account.phone_number ? ` (${account.phone_number})` : ''} disconnected — reconnect it from CRM → WhatsApp to keep auto-reply working.`,
      link: '/crm?tab=whatsapp-web',
    });
  }

  res.json({ account });
});

// .nullish() (not .optional()) on every field the Puppeteer service can
// send as an explicit `null` (e.g. `chatName: chat.isGroup ? chat.name :
// null`) — .optional() alone only allows `undefined`, and rejects a real
// `null`, which every 1:1 (non-group) inbound message hits.
const messageSchema = z.object({
  waChatId: z.string().min(1),
  waId: z.string().min(1), // the contact's own id, distinct from the chat id for groups
  contactName: z.string().nullish(),
  contactPhone: z.string().nullish(),
  isGroup: z.boolean().optional().default(false),
  chatName: z.string().nullish(),
  waMessageId: z.string().nullish(),
  messageType: z.enum(['text', 'image', 'video', 'document', 'audio']).optional().default('text'),
  body: z.string().nullish(),
  mediaBase64: z.string().nullish(),
  mediaMimeType: z.string().nullish(),
});

export const reportInboundMessage = asyncHandler(async (req, res) => {
  const body = messageSchema.parse(req.body);
  const accountId = req.params.id;

  // Per explicit user decision: every real person (not a group) who
  // messages the connected number becomes a tracked lead automatically —
  // reverses Phase 62's original "don't auto-create, this is a personal
  // number" caution. A group's individual sender still gets a contact
  // record (for message attribution) but never becomes a lead purely for
  // posting in a group.
  let contact = await getOrCreateContact(accountId, body.waId, {
    name: body.contactName,
    phone: body.contactPhone,
    isBusiness: false,
    autoCreateLead: !body.isGroup,
  });

  // Defensive retry: a real 1:1 sender should always come back with a
  // client_id (the AI-reply gate below depends on it), but this has been
  // observed live to occasionally not happen on the first pass — several
  // real contacts ended up permanently un-replied-to with no error logged
  // anywhere, root cause not yet pinned down. Re-running the exact same
  // call is safe (idempotent — getOrCreateContact self-heals an existing
  // unlinked row) and guarantees the "every real lead gets a reply"
  // promise actually holds instead of silently depending on the first
  // attempt having worked.
  if (!body.isGroup && !contact.client_id) {
    contact = await getOrCreateContact(accountId, body.waId, {
      name: body.contactName,
      phone: body.contactPhone,
      isBusiness: false,
      autoCreateLead: true,
    });
    if (!contact.client_id) {
      console.error(`[whatsapp-web] contact ${contact.id} (${body.waId}) still has no client_id after retry — needs investigation.`);
    }
  }

  const chat = await getOrCreateChat(accountId, body.waChatId, {
    contactId: body.isGroup ? null : contact.id,
    isGroup: body.isGroup,
    name: body.isGroup ? body.chatName : contact.name,
  });

  const message = await recordInboundMessage({
    chat,
    waMessageId: body.waMessageId,
    messageType: body.messageType,
    body: body.body,
    mediaBuffer: body.mediaBase64 ? Buffer.from(body.mediaBase64, 'base64') : null,
    mediaMimeType: body.mediaMimeType,
  });

  // All automation (AI auto-reply, follow-up cadence, human handoff) only
  // ever touches a non-group chat with a linked client — after the
  // auto-create-lead change above, that's now every real 1:1 sender.
  // `message` is null on a duplicate delivery of the same wa_message_id
  // (already handled — nothing new to react to).
  if (message && !body.isGroup && contact.client_id) {
    // The lead just engaged — any pending follow-up escalation is moot;
    // reset to 0 so a fresh cadence window starts if they go quiet again
    // after whatever reply the AI sends next.
    await query(`UPDATE whatsapp_web_chats SET follow_up_stage = 0 WHERE id = $1`, [chat.id]);

    // Neither awaited — an AI turn and a lead-insights pass can each take
    // a few seconds (real Gemini calls), and there's no reason to hold
    // the Puppeteer service's request open for either. A final failure
    // (retries inside sendMessage already absorb transient Puppeteer
    // glitches) is now also written to client_activities — confirmed
    // live that a console.error-only failure is invisible to everyone;
    // the lead just silently never gets a reply with no record anywhere
    // a human would see it.
    handleInboundTurn(chat, contact.client_id).catch((err) => {
      console.error('[whatsapp-web] AI auto-reply turn failed:', err.message);
      query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
        contact.client_id,
        `AI auto-reply failed to send: ${err.message}`,
      ]).catch(() => {});
    });

    // Captures "what does this lead actually want" into clients.ai_summary
    // (and a score/recommended owner/follow-up timing alongside it) from
    // the conversation's own client_activities log — recordInboundMessage
    // above already logged this message there, so each new message
    // naturally refines the summary as the conversation develops, per an
    // explicit user request that requirements be captured automatically.
    generateLeadInsights(contact.client_id, null).catch((err) =>
      console.error('[whatsapp-web] lead insights refresh failed:', err.message)
    );
  }

  res.status(201).json({ message });
});
