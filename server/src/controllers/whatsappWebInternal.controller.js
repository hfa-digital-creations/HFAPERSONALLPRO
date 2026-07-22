import { z } from 'zod';
import {
  updateAccountStatus,
  getOrCreateContact,
  getOrCreateChat,
  recordInboundMessage,
} from '../services/whatsappWeb.service.js';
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

  res.status(201).json({ message });
});
