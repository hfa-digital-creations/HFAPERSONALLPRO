import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { getIo } from '../sockets/index.js';
import { parseInboundMessage } from '../services/whatsapp.service.js';
import { getOrCreateConversation, handleInboundTurn } from '../services/whatsappConversation.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Meta calls this once when the WhatsApp webhook subscription
// ('whatsapp_business_account' field, a separate subscription from the
// leadgen one) is configured/changed in the App dashboard — identical
// mechanism to metaWebhook.controller.js#verifyWebhook, checked against
// its own WHATSAPP_WEBHOOK_VERIFY_TOKEN.
export const verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token && env.whatsapp.webhookVerifyToken && token === env.whatsapp.webhookVerifyToken) {
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
};

// Copy-identical to metaWebhook.controller.js#isValidSignature — WhatsApp
// webhooks from the same Meta App are signed with the same App Secret,
// same header, same HMAC-SHA256-over-raw-body, same constant-time compare.
function isValidSignature(req) {
  const signature = req.headers['x-hub-signature-256'];
  if (!signature || !env.meta.appSecret || !req.rawBody) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', env.meta.appSecret).update(req.rawBody).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Best-effort phone match against clients.phone — normalizes both sides
// to digits-only so a stored "+91 98765 43210" matches an inbound
// "919876543210" (WhatsApp's wa_id format has no punctuation/plus sign).
async function findClientIdByPhone(phone) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  const { rows } = await query(
    `SELECT id FROM clients WHERE regexp_replace(phone, '\\D', '', 'g') LIKE '%' || $1 ORDER BY created_at DESC LIMIT 1`,
    [digits.slice(-10)] // match on the last 10 digits — tolerant of country-code formatting differences
  );
  return rows[0]?.id || null;
}

async function findPhoneNumberDbId(phoneNumberId) {
  if (!phoneNumberId) return null;
  const { rows } = await query(`SELECT id FROM whatsapp_phone_numbers WHERE phone_number_id = $1`, [phoneNumberId]);
  return rows[0]?.id || null;
}

async function processMessagesChange(value) {
  const inbound = parseInboundMessage(value);
  if (!inbound) return;

  const clientId = await findClientIdByPhone(inbound.from);
  const phoneNumberDbId = await findPhoneNumberDbId(value.metadata?.phone_number_id);

  // whatsapp_conversations.client_id is NOT NULL — a message from a
  // number that matches no CRM contact is still stored (for visibility/
  // manual triage) but has no thread to drive an AI turn through.
  const conversation = clientId ? await getOrCreateConversation(clientId, phoneNumberDbId, inbound.from) : null;

  const { rows } = await query(
    `INSERT INTO whatsapp_messages (wa_message_id, client_id, phone_number_id, conversation_id, direction, message_type, sender_type, body, status, raw_payload)
     VALUES ($1,$2,$3,$4,'inbound',$5,'lead',$6,'delivered',$7)
     ON CONFLICT (wa_message_id) WHERE wa_message_id IS NOT NULL DO NOTHING
     RETURNING *`,
    [inbound.waMessageId, clientId, phoneNumberDbId, conversation?.id || null, inbound.type === 'text' ? 'text' : inbound.type, inbound.body, JSON.stringify(value)]
  );
  if (rows[0]) {
    getIo()?.emit('crm:whatsapp-message', { message: rows[0], clientId });
  }

  if (conversation && rows[0]) {
    // The lead just engaged — any pending follow-up escalation is moot;
    // reset to 0 so a fresh cadence window starts if they go quiet again
    // after whatever reply the AI sends next.
    await query(`UPDATE whatsapp_conversations SET follow_up_stage = 0 WHERE id = $1`, [conversation.id]);
    await handleInboundTurn(conversation, inbound.from);
  }
}

async function processStatusesChange(value) {
  for (const status of value.statuses || []) {
    // 'sent'/'delivered'/'read' map directly; anything else (e.g. Meta's
    // 'failed') falls through to 'failed' rather than silently dropping it.
    const mappedStatus = ['sent', 'delivered', 'read'].includes(status.status) ? status.status : 'failed';
    await query(`UPDATE whatsapp_messages SET status = $2, error = $3 WHERE wa_message_id = $1`, [
      status.id,
      mappedStatus,
      status.errors?.[0]?.title || null,
    ]);
  }
}

// Same durability shape as metaWebhook.controller.js#receiveWebhook: log
// first, ack fast (Meta retries aggressively otherwise), process after —
// a crash mid-processing leaves processed=false for a manual retry
// instead of silently losing the delivery.
export const receiveWebhook = asyncHandler(async (req, res) => {
  const signatureValid = isValidSignature(req);
  const body = req.body || {};

  const entry = body.entry?.[0];
  const change = entry?.changes?.[0];
  const eventType = change?.value?.statuses ? 'statuses' : 'messages';

  const { rows: eventRows } = await query(
    `INSERT INTO whatsapp_webhook_events (event_type, payload, signature_valid) VALUES ($1, $2, $3) RETURNING id`,
    [eventType, JSON.stringify(body), signatureValid]
  );
  const eventId = eventRows[0].id;

  res.sendStatus(200);

  if (!signatureValid) {
    await query('UPDATE whatsapp_webhook_events SET error = $2 WHERE id = $1', [eventId, 'Invalid signature — not processed.']);
    return;
  }

  try {
    for (const e of body.entry || []) {
      for (const c of e.changes || []) {
        if (c.field !== 'messages') continue; // WhatsApp uses one field name for both inbound messages and status updates
        if (c.value.statuses) await processStatusesChange(c.value);
        else if (c.value.messages) await processMessagesChange(c.value);
      }
    }
    await query('UPDATE whatsapp_webhook_events SET processed = true, processed_at = now() WHERE id = $1', [eventId]);
  } catch (err) {
    console.error('[whatsapp webhook] processing failed:', err);
    await query('UPDATE whatsapp_webhook_events SET error = $2, processed_at = now() WHERE id = $1', [eventId, err.message]);
  }
});
