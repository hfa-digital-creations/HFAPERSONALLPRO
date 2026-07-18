import { z } from 'zod';
import { query } from '../config/db.js';
import { decrypt } from '../services/encryption.service.js';
import { sendTextMessage, sendTemplateMessage } from '../services/whatsapp.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

async function getDefaultPhoneNumberWithToken() {
  const { rows } = await query(
    `SELECT pn.id, pn.phone_number_id, t.encrypted_token
     FROM whatsapp_phone_numbers pn
     JOIN whatsapp_accounts a ON a.id = pn.whatsapp_account_id AND a.status = 'active'
     JOIN whatsapp_tokens t ON t.whatsapp_account_id = a.id
     WHERE pn.is_default = true
     ORDER BY t.created_at DESC LIMIT 1`
  );
  return rows[0] || null;
}

const sendSchema = z.object({
  to: z.string().min(8), // WhatsApp's wa_id — digits only, country code included, no leading +
  mode: z.enum(['text', 'template']).default('template'),
  body: z.string().optional(),
  templateName: z.string().optional(),
  languageCode: z.string().optional(),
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

export const listMessagesForClient = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT * FROM whatsapp_messages WHERE client_id = $1 ORDER BY created_at ASC`,
    [req.params.id]
  );
  res.json({ messages: rows });
});
