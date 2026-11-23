import { query } from '../config/db.js';
import { uploadBuffer, getObjectBuffer } from './storage.service.js';
import { getIo } from '../sockets/index.js';
import { env } from '../config/env.js';

// Phase 62's "one shared place" — every write to whatsapp_web_* tables,
// CRM linking, and socket emission happens here, whether the caller is
// the user-facing routes (whatsappWeb.routes.js, sending a message) or
// the internal ingestion routes (whatsappWebInternal.routes.js, an
// inbound event pushed by the standalone Puppeteer service). Mirrors
// metaLeads.service.js's "one entry point" shape for the same reason:
// two call sites writing the same tables independently is how bugs like
// this session's own SQL-type-inference issues hide for a long time.

// Same normalize-both-sides-to-digits, match-on-last-10 approach as
// whatsappWebhook.controller.js#findClientIdByPhone (the official
// channel) — duplicated rather than imported since that function isn't
// exported and this module is deliberately kept independent of the
// official channel's files.
async function findClientIdByPhone(phone) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  const { rows } = await query(
    `SELECT id FROM clients WHERE regexp_replace(phone, '\\D', '', 'g') LIKE '%' || $1 ORDER BY created_at DESC LIMIT 1`,
    [digits.slice(-10)]
  );
  return rows[0]?.id || null;
}

// Per an explicit user decision reversing Phase 62's original "don't
// auto-create, this is a personal/ops number" caution: every real person
// who messages the connected number should become a tracked lead, same
// "search existing, else create" shape as metaLeads.service.js#ingestLead.
// Only called from the inbound path with autoCreateLead:true — an
// outbound automation send to a not-yet-messaged number (sendMessageByPhone)
// does NOT create a lead from this, since that's this app reaching out,
// not someone messaging in.
//
// phoneIsReliable marks whether `phone` is a real dialable number (a
// normal @c.us contact) or a WhatsApp "LID" pseudo-number (see
// whatsappTools.js#save_lead_details). Confirmed live: displaying that
// pseudo-number as "the phone number" in the Contacts tab was actively
// misleading — it's an internal WhatsApp id, not a callable number, and
// nothing before this fix stopped it from being stored as one. When it
// isn't reliable, clients.phone is left null until the lead actually
// confirms a real number via save_lead_details.
//
// whatsappName is WhatsApp's own push name/nickname (often not a real
// name at all, e.g. "VAAH7TH 🐏") — kept in its own column so it's never
// lost, but never used to pre-fill clients.name, which is reserved for
// the real name the lead actually gives while texting (also via
// save_lead_details). name starts as a clear placeholder instead of
// silently reusing whatsappName or the phone pseudo-number.
async function createLeadFromContact(whatsappName, phone, phoneIsReliable) {
  const { rows } = await query(
    `INSERT INTO clients (name, whatsapp_name, phone, status, source, phone_confirmed) VALUES ($1, $2, $3, 'lead', 'whatsapp_web', $4) RETURNING id`,
    ['New WhatsApp Lead', whatsappName || null, phoneIsReliable ? phone : null, phoneIsReliable]
  );
  return rows[0].id;
}

// qrCode and pairingCode are mutually exclusive per call — whichever one
// is passed becomes the account's current linking method and clears the
// other, so a stale QR image can never linger next to a fresh pairing
// code (or vice versa) after switching methods on a reconnect.
export async function updateAccountStatus(accountId, status, { phoneNumber, qrCode, pairingCode } = {}) {
  const { rows } = await query(
    `UPDATE whatsapp_web_accounts
     SET status = $2::varchar,
         phone_number = COALESCE($3, phone_number),
         qr_code = CASE WHEN $2::varchar = 'connected' THEN NULL WHEN $4::text IS NOT NULL THEN $4 WHEN $5::text IS NOT NULL THEN NULL ELSE qr_code END,
         pairing_code = CASE WHEN $2::varchar = 'connected' THEN NULL WHEN $5::text IS NOT NULL THEN $5 WHEN $4::text IS NOT NULL THEN NULL ELSE pairing_code END,
         connected_at = CASE WHEN $2::varchar = 'connected' AND connected_at IS NULL THEN now() ELSE connected_at END
     WHERE id = $1 RETURNING *`,
    [accountId, status, phoneNumber || null, qrCode || null, pairingCode || null]
  );
  const account = rows[0];
  if (account) getIo()?.emit('crm:whatsapp-web-account', { account });
  return account;
}

export async function getOrCreateContact(accountId, waId, { name, phone, isBusiness = false, autoCreateLead = false } = {}) {
  // Check this contact's own already-linked client first — for an
  // unreliable-phone (@lid) contact, clients.phone is deliberately left
  // null (see createLeadFromContact), so findClientIdByPhone alone would
  // find nothing on every later message and keep auto-creating a fresh
  // duplicate lead each time without this check.
  const { rows: existingRows } = await query(
    `SELECT client_id FROM whatsapp_web_contacts WHERE whatsapp_web_account_id = $1 AND wa_id = $2`,
    [accountId, waId]
  );
  let clientId = existingRows[0]?.client_id || (await findClientIdByPhone(phone));
  if (!clientId && autoCreateLead) {
    clientId = await createLeadFromContact(name, phone, phone ? !waId.endsWith('@lid') : false);
  }
  const { rows } = await query(
    `INSERT INTO whatsapp_web_contacts (whatsapp_web_account_id, wa_id, name, phone, is_business, client_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (whatsapp_web_account_id, wa_id) DO UPDATE SET
       name = COALESCE(EXCLUDED.name, whatsapp_web_contacts.name),
       phone = COALESCE(EXCLUDED.phone, whatsapp_web_contacts.phone),
       -- Only ever fills in a previously-unlinked contact — never
       -- overwrites a manual link a user already made from the UI.
       client_id = COALESCE(whatsapp_web_contacts.client_id, EXCLUDED.client_id)
     RETURNING *`,
    [accountId, waId, name || null, phone || null, isBusiness, clientId]
  );

  // Keeps clients.whatsapp_name in sync with WhatsApp's own current
  // display name whenever it's known — not just at initial lead
  // creation. Needed because msg.getContact() (the source of `name`) is
  // a best-effort call that can silently fail on any given message (see
  // whatsapp-web-service/src/index.js) — if that happens to be the very
  // first message that creates the lead, whatsapp_name would otherwise
  // stay permanently null even though a later message does resolve it.
  if (clientId && name) {
    await query(`UPDATE clients SET whatsapp_name = $2 WHERE id = $1 AND whatsapp_name IS DISTINCT FROM $2`, [
      clientId,
      name,
    ]);
  }
  return rows[0];
}

export async function getOrCreateChat(accountId, waChatId, { contactId, isGroup = false, name } = {}) {
  const { rows } = await query(
    `INSERT INTO whatsapp_web_chats (whatsapp_web_account_id, wa_chat_id, contact_id, is_group, name)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (whatsapp_web_account_id, wa_chat_id) DO UPDATE SET
       name = COALESCE(EXCLUDED.name, whatsapp_web_chats.name)
     RETURNING *`,
    [accountId, waChatId, contactId || null, isGroup, name || null]
  );
  return rows[0];
}

async function logClientActivity(clientId, content) {
  if (!clientId) return;
  await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'whatsapp_web', $2)`, [
    clientId,
    content,
  ]);
}

// Called by whatsappWebInternal.routes.js when the Puppeteer service
// reports a real inbound message. mediaBuffer/mediaMimeType are only
// present for non-text messages — uploaded via the exact same
// storage.service.js#uploadBuffer every other module already uses, no
// new storage path.
export async function recordInboundMessage({
  chat,
  waMessageId,
  messageType = 'text',
  body,
  mediaBuffer,
  mediaMimeType,
}) {
  let mediaPath = null;
  if (mediaBuffer) {
    const ext = (mediaMimeType || '').split('/')[1] || 'bin';
    mediaPath = `whatsapp-web/${chat.id}/${waMessageId || Date.now()}.${ext}`;
    await uploadBuffer(mediaPath, mediaBuffer, mediaMimeType || 'application/octet-stream');
  }

  const { rows } = await query(
    `INSERT INTO whatsapp_web_messages (chat_id, wa_message_id, direction, sender_type, message_type, body, media_path, status)
     VALUES ($1, $2, 'inbound', 'contact', $3, $4, $5, 'delivered')
     ON CONFLICT (chat_id, wa_message_id) DO NOTHING
     RETURNING *`,
    [chat.id, waMessageId || null, messageType, body || null, mediaPath]
  );
  const message = rows[0];
  if (!message) return null; // duplicate delivery of the same wa_message_id — nothing new to do

  await query(
    `UPDATE whatsapp_web_chats SET last_message_at = now(), unread_count = unread_count + 1 WHERE id = $1`,
    [chat.id]
  );

  const { rows: contactRows } = await query('SELECT client_id, name FROM whatsapp_web_contacts WHERE id = $1', [
    chat.contact_id,
  ]);
  const clientId = contactRows[0]?.client_id;
  if (clientId) {
    logClientActivity(
      clientId,
      `WhatsApp Web message from ${contactRows[0].name || 'contact'}: ${body || `(${messageType})`}`
    ).catch((err) => console.error('[whatsapp-web] activity log failed:', err.message));
  }

  getIo()?.emit('crm:whatsapp-web-message', { message, chatId: chat.id });
  return message;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Confirmed live: a send can transiently fail with a Puppeteer-level
// error ("Attempted to use detached Frame ...") that has nothing to do
// with the message itself — the underlying Chromium page/frame
// momentarily destabilizes (the same broad class of whatsapp-web.js/
// WhatsApp-Web-internals flakiness already hit elsewhere in this
// integration), and a retry moments later succeeds normally. Without
// this, handleInboundTurn's own catch just logged the error to the
// console and gave up — a real lead's AI reply silently vanished with
// no retry and nothing recorded anywhere a human could see it. Two
// retries, short fixed delay — this is about riding out a
// sub-second-scale glitch, not working around a sustained outage.
async function sendViaWhatsAppWebService(accountId, path, payload, attempts = 3) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(1500);
    try {
      const res = await fetch(`${env.whatsappWeb.serviceUrl}/accounts/${accountId}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': env.whatsappWeb.serviceApiKey },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `whatsapp-web-service responded ${res.status}`);
      return data;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

// Shared by the user-facing "send a message" endpoint and (later) any
// automation action — the one place that both calls the Puppeteer
// service to actually dispatch and records the resulting row, so
// there's never a message sent without a matching local record or vice
// versa.
export async function sendMessage({ accountId, chatId, body, senderType = 'user' }) {
  const { rows: chatRows } = await query(
    `SELECT c.*, a.id AS account_id FROM whatsapp_web_chats c
     JOIN whatsapp_web_accounts a ON a.id = c.whatsapp_web_account_id
     WHERE c.id = $1 AND c.whatsapp_web_account_id = $2`,
    [chatId, accountId]
  );
  const chat = chatRows[0];
  if (!chat) throw new Error('Chat not found for this account');

  const data = await sendViaWhatsAppWebService(accountId, '/send', { waChatId: chat.wa_chat_id, body });

  const { rows } = await query(
    `INSERT INTO whatsapp_web_messages (chat_id, wa_message_id, direction, sender_type, message_type, body, status)
     VALUES ($1, $2, 'outbound', $3, 'text', $4, 'sent') RETURNING *`,
    [chatId, data.waMessageId || null, senderType, body]
  );
  const message = rows[0];

  // last_outbound_at is the anchor followUpCadence.service.js measures
  // every cadence delay from — updated on every actual outbound send
  // (welcome, AI reply, or a follow-up itself), same role
  // whatsapp_conversations.last_outbound_at played on the official channel.
  await query(`UPDATE whatsapp_web_chats SET last_message_at = now(), last_outbound_at = now() WHERE id = $1`, [chatId]);
  getIo()?.emit('crm:whatsapp-web-message', { message, chatId });
  return message;
}

// The outbound counterpart to inbound media handling (recordInboundMessage
// already uploads inbound media to MinIO) — sends a file that already
// exists in MinIO (a proposal PDF, in practice) as a WhatsApp document.
// Mirrors sendMessage's shape exactly (resolve chat -> call the
// Puppeteer service -> record the outbound row -> bump last_message_at
// -> emit), just reading the file from storage first and sending
// message_type 'document' with media_path instead of a plain body.
export async function sendMediaMessage({ accountId, chatId, objectKey, filename, mimeType, caption, senderType = 'ai' }) {
  const { rows: chatRows } = await query(
    `SELECT c.*, a.id AS account_id FROM whatsapp_web_chats c
     JOIN whatsapp_web_accounts a ON a.id = c.whatsapp_web_account_id
     WHERE c.id = $1 AND c.whatsapp_web_account_id = $2`,
    [chatId, accountId]
  );
  const chat = chatRows[0];
  if (!chat) throw new Error('Chat not found for this account');

  const buffer = await getObjectBuffer(objectKey);
  const data = await sendViaWhatsAppWebService(accountId, '/send-media', {
    waChatId: chat.wa_chat_id,
    mediaBase64: buffer.toString('base64'),
    mimeType,
    filename,
    caption,
  });

  const { rows } = await query(
    `INSERT INTO whatsapp_web_messages (chat_id, wa_message_id, direction, sender_type, message_type, body, media_path, status)
     VALUES ($1, $2, 'outbound', $3, 'document', $4, $5, 'sent') RETURNING *`,
    [chatId, data.waMessageId || null, senderType, caption || null, objectKey]
  );
  const message = rows[0];

  await query(`UPDATE whatsapp_web_chats SET last_message_at = now(), last_outbound_at = now() WHERE id = $1`, [chatId]);
  getIo()?.emit('crm:whatsapp-web-message', { message, chatId });
  return message;
}

// Real interactive buttons (whatsapp-web.js's Buttons class), not a
// plain-text fallback — see the whatsapp-web-service /send-buttons
// handler's own comment for the real, documented caveat: WhatsApp's
// backend doesn't reliably render these for non-Business-API senders
// anymore, so "sent successfully" here is not proof the recipient saw
// tappable buttons. `buttons` is a plain array of up to 3 short label
// strings (WhatsApp's own limit).
export async function sendButtonsMessage({ accountId, chatId, body, buttons, title, footer, senderType = 'ai' }) {
  const { rows: chatRows } = await query(
    `SELECT c.*, a.id AS account_id FROM whatsapp_web_chats c
     JOIN whatsapp_web_accounts a ON a.id = c.whatsapp_web_account_id
     WHERE c.id = $1 AND c.whatsapp_web_account_id = $2`,
    [chatId, accountId]
  );
  const chat = chatRows[0];
  if (!chat) throw new Error('Chat not found for this account');

  const data = await sendViaWhatsAppWebService(accountId, '/send-buttons', { waChatId: chat.wa_chat_id, body, buttons, title, footer });

  const { rows } = await query(
    `INSERT INTO whatsapp_web_messages (chat_id, wa_message_id, direction, sender_type, message_type, body, status)
     VALUES ($1, $2, 'outbound', $3, 'text', $4, 'sent') RETURNING *`,
    [chatId, data.waMessageId || null, senderType, `${body}\n${buttons.map((b) => `[${b}]`).join(' ')}`]
  );
  const message = rows[0];

  await query(`UPDATE whatsapp_web_chats SET last_message_at = now(), last_outbound_at = now() WHERE id = $1`, [chatId]);
  getIo()?.emit('crm:whatsapp-web-message', { message, chatId });
  return message;
}

// For the automation action (POST /automation/actions/whatsapp-web/send)
// — an n8n workflow knows a phone number, not one of this app's own chat
// ids, and may be messaging a contact who has never texted this number
// before (no existing chat row yet). The whatsapp-web-service resolves
// the phone to a real WhatsApp id and sends, creating the chat on
// WhatsApp's side if needed; this then does the same
// getOrCreateContact/getOrCreateChat + record-message steps the inbound
// path already does, so a phone-based automation send ends up
// indistinguishable in the UI from a chat a human started.
export async function sendMessageByPhone({ accountId, phone, body, senderType = 'ai' }) {
  const data = await sendViaWhatsAppWebService(accountId, '/send-to-number', { phone, body });

  const contact = await getOrCreateContact(accountId, data.waId, { phone });
  const chat = await getOrCreateChat(accountId, data.waChatId, { contactId: contact.id });

  const { rows } = await query(
    `INSERT INTO whatsapp_web_messages (chat_id, wa_message_id, direction, sender_type, message_type, body, status)
     VALUES ($1, $2, 'outbound', $3, 'text', $4, 'sent') RETURNING *`,
    [chat.id, data.waMessageId || null, senderType, body]
  );
  const message = rows[0];

  await query(`UPDATE whatsapp_web_chats SET last_message_at = now(), last_outbound_at = now() WHERE id = $1`, [chat.id]);
  getIo()?.emit('crm:whatsapp-web-message', { message, chatId: chat.id });
  return message;
}

// Which connected number automation (welcome/follow-up/report/AI-reply)
// sends from — the whatsapp-web.js analogue of the old
// whatsapp_phone_numbers.is_default. Throws rather than returning null
// so every automation call site fails loudly with an actionable message
// instead of silently no-op'ing when nothing is configured yet.
export async function getAutomationDefaultAccount() {
  const { rows } = await query(
    `SELECT * FROM whatsapp_web_accounts WHERE is_automation_default = true AND status = 'connected' LIMIT 1`
  );
  if (!rows[0]) {
    throw new Error('No WhatsApp Web number is set as the automation default — connect one and mark it as default first.');
  }
  return rows[0];
}

// Shared by every best-effort automation send in the billing/quotation
// paths (payment links, subscription checkout links, payment-success
// receipts): if the first attempt fails, keep retrying in the background
// — deliberately NOT awaited by callers, so an HTTP response never blocks
// on WhatsApp being slow to recover — for up to 2 minutes before giving
// up for good. Matches this app's existing "best-effort, log on failure"
// stance; a caller that wants to report an immediate result should still
// attempt one send itself first and only hand the retry off on failure.
export function retryWhatsAppSend(sendFn, { label = 'whatsapp send', timeoutMs = 120000, intervalMs = 15000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  (async () => {
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, Math.min(intervalMs, Math.max(0, deadline - Date.now()))));
      try {
        await sendFn();
        console.log(`[whatsapp retry] ${label} succeeded on retry.`);
        return;
      } catch (err) {
        if (Date.now() >= deadline) {
          console.error(`[whatsapp retry] ${label} gave up after 2 minutes:`, err.message);
        }
      }
    }
  })();
}

export async function setAutomationDefaultAccount(accountId) {
  await query(`UPDATE whatsapp_web_accounts SET is_automation_default = false WHERE is_automation_default = true`);
  const { rows } = await query(
    `UPDATE whatsapp_web_accounts SET is_automation_default = true WHERE id = $1 RETURNING *`,
    [accountId]
  );
  return rows[0];
}

// The whatsapp-web.js analogue of the old getOrCreateConversation — used
// by leadWelcome.service.js and anything else that starts from a CRM
// client rather than an inbound WhatsApp event. Looks up the client's
// phone, then reuses the exact same getOrCreateContact/getOrCreateChat
// this module already uses for inbound messages, so a client-initiated
// automation chat is indistinguishable in the UI from one a lead started.
export async function getOrCreateChatForClient(clientId) {
  const { rows } = await query('SELECT phone, name FROM clients WHERE id = $1', [clientId]);
  const client = rows[0];
  if (!client?.phone) throw new Error('This client has no phone number on file.');

  const account = await getAutomationDefaultAccount();

  // Confirmed live: constructing a fresh phone@c.us JID and sending to it
  // can fail outright ("No LID for user") for a contact whose real,
  // already-established WhatsApp identity is only reachable through a
  // different address — most commonly their privacy-routed @lid, from
  // an earlier inbound conversation (see phone_confirmed's own
  // reasoning in whatsappTools.js#save_lead_details for why a client's
  // phone number and their actual reachable WhatsApp address aren't
  // always the same thing). If this client already has a linked
  // contact with real chat activity, reuse that exact address instead
  // of gambling on a newly-constructed one WhatsApp may not be able to
  // resolve. Only falls through to constructing fresh @c.us when no
  // prior contact exists at all — the genuinely-new-lead case, where
  // there's nothing to reuse yet.
  const { rows: existingContactRows } = await query(
    `SELECT c.id, c.wa_id FROM whatsapp_web_contacts c
     LEFT JOIN whatsapp_web_chats ch ON ch.contact_id = c.id
     WHERE c.client_id = $1 AND c.whatsapp_web_account_id = $2
     ORDER BY ch.last_message_at DESC NULLS LAST LIMIT 1`,
    [clientId, account.id]
  );
  const existing = existingContactRows[0];

  const waId = existing?.wa_id || `${client.phone.replace(/\D/g, '')}@c.us`;
  const contact = existing
    ? { id: existing.id, client_id: clientId }
    : await getOrCreateContact(account.id, waId, { name: client.name, phone: client.phone });

  // A fresh contact from getOrCreateContact() above may already have
  // client_id filled in via findClientIdByPhone's fuzzy match, but that's
  // not guaranteed (e.g. the client's phone format doesn't match the
  // last-10-digit heuristic) — set it explicitly here since the caller
  // already knows the exact client_id with certainty.
  if (contact.client_id !== clientId) {
    await query('UPDATE whatsapp_web_contacts SET client_id = $2 WHERE id = $1', [contact.id, clientId]);
    contact.client_id = clientId;
  }
  const chat = await getOrCreateChat(account.id, waId, { contactId: contact.id });
  return { chat, account };
}

// Self-healing for "auto-reply should always be live" — the microservice
// only knows about a session once something explicitly calls its
// /accounts/:id/start (whatsappWeb.controller.js#createAccount, for a
// brand-new pairing). Nothing has ever called it again for an EXISTING
// account after the microservice's own process restarts (a rebuild/
// deploy, a crash, the container recreating on a host reboot) — its
// in-memory `clients` Map just comes back empty, silently leaving every
// account's auto-reply dead until a human notices and manually
// reconnects (which, worse, meant re-pairing from scratch, since
// whatsappWeb.controller.js#createAccount always mints a brand-new
// account id rather than resuming the existing one whatsapp-web.js's
// LocalAuth already has valid, persisted session data for on disk).
// Run on server boot and on a recurring timer (see whatsappSessionWatchdog
// .job.js) so a microservice restart at any time gets picked up and
// self-repaired without anyone noticing it happened.
export async function reconcileWhatsappWebSessions() {
  if (!env.whatsappWeb.serviceApiKey) return { checked: 0, restarted: 0 };

  const { rows: shouldBeConnected } = await query(
    `SELECT id, phone_number FROM whatsapp_web_accounts WHERE status = 'connected'`
  );
  if (shouldBeConnected.length === 0) return { checked: 0, restarted: 0 };

  let activeSessionIds;
  try {
    const res = await fetch(`${env.whatsappWeb.serviceUrl}/health`, {
      headers: { 'x-api-key': env.whatsappWeb.serviceApiKey },
    });
    if (!res.ok) throw new Error(`whatsapp-web-service /health responded ${res.status}`);
    const health = await res.json();
    activeSessionIds = new Set(Object.keys(health.sessions || {}));
  } catch (err) {
    console.error('[whatsapp-web] session reconciliation could not reach whatsapp-web-service:', err.message);
    return { checked: shouldBeConnected.length, restarted: 0 };
  }

  let restarted = 0;
  for (const account of shouldBeConnected) {
    if (activeSessionIds.has(account.id)) continue;
    console.warn(`[whatsapp-web] account ${account.id} is marked connected but has no active session — restarting it.`);
    try {
      const res = await fetch(`${env.whatsappWeb.serviceUrl}/accounts/${account.id}/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': env.whatsappWeb.serviceApiKey },
        body: JSON.stringify(account.phone_number ? { phoneNumber: account.phone_number } : {}),
      });
      if (!res.ok) throw new Error(`start responded ${res.status}`);
      restarted += 1;
    } catch (err) {
      console.error(`[whatsapp-web] failed to auto-restart session ${account.id}:`, err.message);
    }
  }
  return { checked: shouldBeConnected.length, restarted };
}
