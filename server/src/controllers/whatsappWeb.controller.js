import { z } from 'zod';
import { query } from '../config/db.js';
import { env } from '../config/env.js';
import { sendMessage as sendMessageService, sendMediaMessage, setAutomationDefaultAccount } from '../services/whatsappWeb.service.js';
import { resumeAiForChat } from '../services/humanHandoff.service.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import { getIo } from '../sockets/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

// Thin fetch wrapper for calling the standalone Puppeteer service's own
// small control API (start/stop a session) — the actual message-send
// path lives in whatsappWeb.service.js#sendMessage since it also needs
// to record the resulting row, not just call out.
async function callService(path, options = {}) {
  if (!env.whatsappWeb.serviceApiKey) {
    throw new ApiError(503, 'WhatsApp Web is not configured — set WHATSAPP_WEB_SERVICE_API_KEY.');
  }
  const res = await fetch(`${env.whatsappWeb.serviceUrl}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'x-api-key': env.whatsappWeb.serviceApiKey, ...options.headers },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(502, data.error || `whatsapp-web-service responded ${res.status}`);
  return data;
}

export const listAccounts = asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT * FROM whatsapp_web_accounts ORDER BY created_at DESC`);
  res.json({ accounts: rows });
});

// phoneNumber, if given, switches the session to whatsapp-web.js's
// "Link with phone number" pairing-code flow instead of a QR code — the
// library requires it "international, symbol-free" (e.g. 917708786087),
// same normalization this app already applies to lead phone numbers in
// save_lead_details (whatsappTools.js), so the same 7-15-digit rule
// applies here rather than inventing a separate one.
const createAccountSchema = z.object({
  label: z.string().min(1).max(150),
  phoneNumber: z
    .string()
    .transform((v) => v.replace(/[\s\-()+]/g, ''))
    .refine((v) => /^\d{7,15}$/.test(v), 'Phone number must be 7-15 digits, with country code, no symbols')
    .optional(),
});

export const createAccount = asyncHandler(async (req, res) => {
  const { label, phoneNumber } = createAccountSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO whatsapp_web_accounts (label, status, created_by) VALUES ($1, 'initializing', $2) RETURNING *`,
    [label, req.user.id]
  );
  const account = rows[0];

  // Not awaited-to-block-the-response — starting a Chromium session and
  // generating a QR code (or pairing code) takes a few seconds; the
  // frontend watches crm:whatsapp-web-account socket events for
  // status/QR/code updates rather than this request hanging open.
  callService(`/accounts/${account.id}/start`, {
    method: 'POST',
    body: JSON.stringify(phoneNumber ? { phoneNumber } : {}),
  }).catch((err) => console.error('[whatsapp-web] failed to start session:', err.message));

  res.status(201).json({ account });
});

export const setAutomationDefault = asyncHandler(async (req, res) => {
  const account = await setAutomationDefaultAccount(req.params.id);
  if (!account) throw new ApiError(404, 'Account not found');
  res.json({ account });
});

export const disconnectAccount = asyncHandler(async (req, res) => {
  await callService(`/accounts/${req.params.id}/stop`, { method: 'POST' });
  const { rows } = await query(
    `UPDATE whatsapp_web_accounts SET status = 'disconnected' WHERE id = $1 RETURNING *`,
    [req.params.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Account not found');
  res.json({ account: rows[0] });
});

export const deleteAccount = asyncHandler(async (req, res) => {
  await callService(`/accounts/${req.params.id}/logout`, { method: 'POST' }).catch((err) =>
    console.error('[whatsapp-web] logout call failed (continuing with local delete):', err.message)
  );
  const { rowCount } = await query('DELETE FROM whatsapp_web_accounts WHERE id = $1', [req.params.id]);
  if (!rowCount) throw new ApiError(404, 'Account not found');
  res.status(204).send();
});

export const listChats = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT c.*, ct.name AS contact_name, ct.phone AS contact_phone, ct.client_id,
            cl.name AS client_name, a.label AS account_label
     FROM whatsapp_web_chats c
     JOIN whatsapp_web_accounts a ON a.id = c.whatsapp_web_account_id
     LEFT JOIN whatsapp_web_contacts ct ON ct.id = c.contact_id
     LEFT JOIN clients cl ON cl.id = ct.client_id
     WHERE ($1::uuid IS NULL OR c.whatsapp_web_account_id = $1)
     ORDER BY c.pinned DESC, c.last_message_at DESC NULLS LAST`,
    [req.query.accountId || null]
  );
  res.json({ chats: rows });
});

export const listMessages = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM whatsapp_web_messages WHERE chat_id = $1 ORDER BY created_at ASC LIMIT 200`,
    [req.params.id]
  );
  res.json({ messages: rows });
});

export const markChatRead = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE whatsapp_web_chats SET unread_count = 0 WHERE id = $1 RETURNING *`,
    [req.params.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Chat not found');
  res.json({ chat: rows[0] });
});

// The explicit human action that hands a pending_human/human_active chat
// back to the AI — see resumeAiForChat's own comment for why this exists
// at all (nothing ever did this before, so a handoff was a one-way, dead
// end for the lead).
export const resumeChat = asyncHandler(async (req, res) => {
  const chat = await resumeAiForChat(req.params.id);
  if (!chat) throw new ApiError(404, 'Chat not found');
  getIo()?.emit('crm:whatsapp-web-resumed', { chatId: chat.id });
  res.json({ chat });
});

const sendSchema = z.object({ body: z.string().min(1) });

export const sendMessage = asyncHandler(async (req, res) => {
  const { body } = sendSchema.parse(req.body);
  const { rows } = await query('SELECT whatsapp_web_account_id FROM whatsapp_web_chats WHERE id = $1', [
    req.params.id,
  ]);
  if (!rows[0]) throw new ApiError(404, 'Chat not found');

  const message = await sendMessageService({
    accountId: rows[0].whatsapp_web_account_id,
    chatId: req.params.id,
    body,
    senderType: 'user',
  });
  res.status(201).json({ message });
});

export const listLabels = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM whatsapp_web_labels ORDER BY name ASC');
  res.json({ labels: rows });
});

const labelSchema = z.object({ name: z.string().min(1).max(50), color: z.string().max(20).optional() });

export const createLabel = asyncHandler(async (req, res) => {
  const body = labelSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO whatsapp_web_labels (name, color) VALUES ($1, COALESCE($2, 'slate')) RETURNING *`,
    [body.name, body.color || null]
  );
  res.status(201).json({ label: rows[0] });
});

export const listQuickReplies = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM whatsapp_web_quick_replies ORDER BY shortcut ASC');
  res.json({ quickReplies: rows });
});

const quickReplySchema = z.object({ shortcut: z.string().min(1).max(50), body: z.string().min(1) });

export const createQuickReply = asyncHandler(async (req, res) => {
  const body = quickReplySchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO whatsapp_web_quick_replies (shortcut, body, created_by) VALUES ($1, $2, $3) RETURNING *`,
    [body.shortcut, body.body, req.user.id]
  );
  res.status(201).json({ quickReply: rows[0] });
});

// The draft_and_approve-mode queue — every AI-drafted reply currently
// awaiting a human decision, across all chats, newest first. Replaces
// the deleted whatsappMessages.controller.js#listPendingDrafts.
export const listPendingDrafts = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT pa.*,
            cl.name AS client_name,
            ct.phone AS contact_phone,
            p.title AS proposal_title,
            p.items AS proposal_items,
            p.subtotal AS proposal_subtotal,
            p.tax_rate AS proposal_tax_rate,
            p.tax_amount AS proposal_tax_amount,
            p.total_amount AS proposal_total_amount,
            p.discount_percent AS proposal_discount_percent,
            p.notes AS proposal_notes,
            p.project_timeline AS proposal_timeline,
            p.deliverables AS proposal_deliverables
     FROM whatsapp_web_pending_actions pa
     JOIN whatsapp_web_chats wc ON wc.id = pa.chat_id
     LEFT JOIN whatsapp_web_contacts ct ON ct.id = wc.contact_id
     LEFT JOIN clients cl ON cl.id = ct.client_id
     LEFT JOIN proposals p ON p.id = pa.proposal_id
     WHERE pa.status = 'pending'
     ORDER BY pa.created_at DESC`
  );
  res.json({ drafts: rows });
});

export const previewDraftMedia = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT pa.media_path, pa.media_filename, p.pdf_path AS proposal_pdf_path
     FROM whatsapp_web_pending_actions pa
     LEFT JOIN proposals p ON p.id = pa.proposal_id
     WHERE pa.id = $1`,
    [req.params.id]
  );
  const draft = rows[0];
  if (!draft) throw new ApiError(404, 'Draft not found.');

  const objectKey = draft.media_path || draft.proposal_pdf_path;
  if (!objectKey) throw new ApiError(404, 'No quotation PDF attached to this draft.');

  const isDownload = req.query.download === '1' || req.query.download === 'true';
  await streamObjectToResponse(objectKey, res, {
    contentType: 'application/pdf',
    filename: isDownload ? (draft.media_filename || 'quotation.pdf') : undefined,
  });
});

// WHERE status = 'pending' is the same concurrency guard the deleted
// official-channel version used — only one of two concurrent approve/
// decline requests for the same draft can ever actually send it.
async function resolveDraft(id, status) {
  const { rows } = await query(
    `UPDATE whatsapp_web_pending_actions SET status = $2, resolved_at = now() WHERE id = $1 AND status = 'pending' RETURNING *`,
    [id, status]
  );
  return rows[0];
}

export const approveDraft = asyncHandler(async (req, res) => {
  const draft = await resolveDraft(req.params.id, 'approved');
  if (!draft) throw new ApiError(410, 'This draft has already been resolved or does not exist.');

  const { rows: chatRows } = await query(`SELECT * FROM whatsapp_web_chats WHERE id = $1`, [draft.chat_id]);
  const chat = chatRows[0];
  if (!chat) throw new ApiError(404, 'Chat not found.');

  try {
    // A quotation draft (media_path set — see whatsappWebConversation
    // .service.js#deliverQuotation) sends the PDF as a document with
    // drafted_body as its caption; every other draft is the existing
    // plain-text AI-reply path.
    const message = draft.media_path
      ? await sendMediaMessage({
          accountId: chat.whatsapp_web_account_id,
          chatId: chat.id,
          objectKey: draft.media_path,
          filename: draft.media_filename || 'quotation.pdf',
          mimeType: 'application/pdf',
          caption: draft.drafted_body,
          senderType: 'ai',
        })
      : await sendMessageService({
          accountId: chat.whatsapp_web_account_id,
          chatId: chat.id,
          body: draft.drafted_body,
          senderType: 'ai',
        });
    res.json({ draft, message });
  } catch (err) {
    // The draft was already marked 'approved' above (the concurrency
    // guard against a double-click) before the send was attempted — on
    // failure, revert it back to 'pending' so it stays retryable in the
    // queue instead of silently vanishing in a dead state.
    await query(`UPDATE whatsapp_web_pending_actions SET status = 'pending', resolved_at = NULL WHERE id = $1`, [draft.id]);
    throw err;
  }
});

export const declineDraft = asyncHandler(async (req, res) => {
  const draft = await resolveDraft(req.params.id, 'declined');
  if (!draft) throw new ApiError(410, 'This draft has already been resolved or does not exist.');
  res.json({ draft });
});

// Replaces the deleted whatsappMessages.controller.js#listMessagesForClient
// — joins through contacts/chats since messages are keyed by chat_id, not
// client_id directly.
export const listMessagesForClient = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT m.* FROM whatsapp_web_messages m
     JOIN whatsapp_web_chats wc ON wc.id = m.chat_id
     JOIN whatsapp_web_contacts ct ON ct.id = wc.contact_id
     WHERE ct.client_id = $1
     ORDER BY m.created_at ASC`,
    [req.params.id]
  );
  res.json({ messages: rows });
});
