import { z } from 'zod';
import { query } from '../config/db.js';
import { decrypt } from '../services/encryption.service.js';
import { sendTextMessage, sendTemplateMessage, getDefaultPhoneNumberWithToken } from '../services/whatsapp.service.js';
import { sendConversationReply, listConversations as listConversationsService } from '../services/whatsappConversation.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const sendSchema = z.object({
  to: z.string().min(8), // WhatsApp's wa_id — digits only, country code included, no leading +
  mode: z.enum(['text', 'template']).default('template'),
  body: z.string().optional(),
  templateName: z.string().optional(),
  languageCode: z.string().optional(),
  // Positional {{1}}, {{2}}... body variables — a real approved template
  // with a variable (e.g. "Hi {{1}}") previously had no way to be filled
  // in from this form at all, so Meta rejected it with
  // "(#132000) Number of parameters does not match the expected number".
  templateParams: z.array(z.string()).optional(),
});

// Manual/test send — Phase 54's verification entry point (no AI, no
// autonomy toggle; that's a later phase). Defaults to Meta's
// pre-approved 'hello_world' sample template so this is testable
// immediately, before any custom template exists/is approved.
export const sendMessage = asyncHandler(async (req, res) => {
  const body = sendSchema.parse(req.body);
  const target = await getDefaultPhoneNumberWithToken();
  if (!target) throw new ApiError(503, 'No connected WhatsApp phone number — connect a WhatsApp Business Account first.');

  const accessToken = decrypt(target.encrypted_token);
  let result;
  let messageType;
  let templateName = null;

  if (body.mode === 'template') {
    templateName = body.templateName || 'hello_world';
    result = await sendTemplateMessage({
      phoneNumberId: target.phone_number_id,
      accessToken,
      to: body.to,
      templateName,
      languageCode: body.languageCode || 'en_US',
      params: body.templateParams || [],
    });
    messageType = 'template';
  } else {
    if (!body.body) throw new ApiError(400, 'body is required when mode is "text".');
    result = await sendTextMessage({ phoneNumberId: target.phone_number_id, accessToken, to: body.to, body: body.body });
    messageType = 'text';
  }

  const { rows } = await query(
    `INSERT INTO whatsapp_messages (wa_message_id, phone_number_id, direction, message_type, template_name, body, status)
     VALUES ($1,$2,'outbound',$3,$4,$5,$6) RETURNING *`,
    [result.waMessageId, target.id, messageType, templateName, body.body || null, result.waMessageId ? 'sent' : 'failed']
  );

  res.json({ message: rows[0] });
});

// Built in Phase 55 but never registered as a route — there was no way,
// UI or API, to actually read a lead's WhatsApp conversation transcript.
export const listMessagesForClient = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM whatsapp_messages WHERE client_id = $1 ORDER BY created_at ASC`,
    [req.params.id]
  );
  res.json({ messages: rows });
});

export const listConversations = asyncHandler(async (req, res) => {
  res.json({ conversations: await listConversationsService() });
});

// The manual "Send a Test Message" path (sendMessage above) has no
// client_id/conversation_id, so these rows are invisible to both
// listMessagesForClient and the conversation transcript viewer — the
// UI only ever showed the synchronous "sent" status at send time and
// never learned about a later async failure (e.g. a real one hit live:
// Meta accepting a send with a real wamid, then failing it minutes
// later via webhook with "Business eligibility payment issue" — a
// billing gap invisible anywhere in this app's own UI until now).
export const listRecentMessages = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM whatsapp_messages WHERE direction = 'outbound' ORDER BY created_at DESC LIMIT 15`
  );
  res.json({ messages: rows });
});

// The draft_and_approve-mode queue — every AI-drafted reply currently
// awaiting a human decision, across all conversations, newest first.
export const listPendingDrafts = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT pa.*, c.name AS client_name, wc.lead_wa_id
     FROM whatsapp_pending_actions pa
     JOIN whatsapp_conversations wc ON wc.id = pa.conversation_id
     JOIN clients c ON c.id = wc.client_id
     WHERE pa.status = 'pending'
     ORDER BY pa.created_at DESC`
  );
  res.json({ drafts: rows });
});

// WHERE status = 'pending' is the same concurrency guard
// resolvePendingAction() uses for ai_pending_actions — only one of two
// concurrent approve/decline requests for the same draft can ever
// actually send it.
async function resolveDraft(id, status) {
  const { rows } = await query(
    `UPDATE whatsapp_pending_actions SET status = $2, resolved_at = now() WHERE id = $1 AND status = 'pending' RETURNING *`,
    [id, status]
  );
  return rows[0];
}

export const approveDraft = asyncHandler(async (req, res) => {
  const draft = await resolveDraft(req.params.id, 'approved');
  if (!draft) throw new ApiError(410, 'This draft has already been resolved or does not exist.');

  const { rows: convRows } = await query(`SELECT * FROM whatsapp_conversations WHERE id = $1`, [draft.conversation_id]);
  const conversation = convRows[0];
  if (!conversation) throw new ApiError(404, 'Conversation not found.');

  try {
    const template = draft.message_type === 'template' ? { name: draft.template_name, languageCode: 'en_US' } : null;
    const message = await sendConversationReply(conversation, conversation.lead_wa_id, draft.drafted_body, template);
    res.json({ draft, message });
  } catch (err) {
    // The draft was already marked 'approved' above (the concurrency
    // guard against a double-click) before the send was attempted — on
    // failure, revert it back to 'pending' so it stays retryable in the
    // queue instead of silently vanishing in a dead "approved but never
    // actually sent" state.
    await query(`UPDATE whatsapp_pending_actions SET status = 'pending', resolved_at = NULL WHERE id = $1`, [draft.id]);
    throw err;
  }
});

export const declineDraft = asyncHandler(async (req, res) => {
  const draft = await resolveDraft(req.params.id, 'declined');
  if (!draft) throw new ApiError(410, 'This draft has already been resolved or does not exist.');
  res.json({ draft });
});
