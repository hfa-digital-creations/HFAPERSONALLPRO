import { z } from 'zod';
import { query } from '../config/db.js';
import {
  updateAccountStatus,
  getOrCreateContact,
  getOrCreateChat,
  recordInboundMessage,
} from '../services/whatsappWeb.service.js';
import { handleInboundTurn } from '../services/whatsappWebConversation.service.js';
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

export const reportReady = asyncHandler(async (req, res) => {
  const { phoneNumber } = z.object({ phoneNumber: z.string().min(1) }).parse(req.body);
  const account = await updateAccountStatus(req.params.id, 'connected', { phoneNumber });
  res.json({ account });
});

export const reportDisconnected = asyncHandler(async (req, res) => {
  const account = await updateAccountStatus(req.params.id, 'disconnected');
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

  const contact = await getOrCreateContact(accountId, body.waId, {
    name: body.contactName,
    phone: body.contactPhone,
    isBusiness: false,
  });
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
  // ever touches a chat whose contact is linked to a real CRM client —
  // never a group, and never an unlinked family/wrong-number/personal
  // contact, matching Phase 62's own "don't auto-treat every contact as
  // a lead" scoping. `message` is null on a duplicate delivery of the
  // same wa_message_id (already handled — nothing new to react to).
  if (message && !body.isGroup && contact.client_id) {
    // The lead just engaged — any pending follow-up escalation is moot;
    // reset to 0 so a fresh cadence window starts if they go quiet again
    // after whatever reply the AI sends next.
    await query(`UPDATE whatsapp_web_chats SET follow_up_stage = 0 WHERE id = $1`, [chat.id]);

    // Not awaited — an AI turn can take a few seconds (a real Gemini
    // call), and there's no reason to hold the Puppeteer service's
    // request open for it; errors are caught and logged rather than
    // silently swallowed or left as an unhandled rejection.
    handleInboundTurn(chat, contact.client_id).catch((err) =>
      console.error('[whatsapp-web] AI auto-reply turn failed:', err.message)
    );
  }

  res.status(201).json({ message });
});
