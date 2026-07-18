import { z } from 'zod';
import { listTemplates, upsertTemplate } from '../services/whatsappTemplates.service.js';
import { listWabaTemplates } from '../services/whatsapp.service.js';
import { decrypt } from '../services/encryption.service.js';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

export const getTemplates = asyncHandler(async (req, res) => {
  res.json({ templates: await listTemplates() });
});

// Meta's real, live, approved-or-not template list for one connected
// account — not this app's own local record of what a human typed.
// Surfaced in the UI so a template can be picked instead of guessed,
// closing the gap that produced a real (#132001) "Template name does
// not exist" send failure.
export const getMetaTemplatesForAccount = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT a.waba_id, a.business_name, t.encrypted_token
     FROM whatsapp_accounts a
     JOIN whatsapp_tokens t ON t.whatsapp_account_id = a.id
     WHERE a.id = $1 AND a.status = 'active'`,
    [req.params.id]
  );
  if (!rows[0]) throw new ApiError(404, 'WhatsApp account not found or not active.');

  const accessToken = decrypt(rows[0].encrypted_token);
  const templates = await listWabaTemplates(rows[0].waba_id, accessToken);
  res.json({ businessName: rows[0].business_name, templates });
});

const upsertSchema = z.object({
  name: z.string().min(1),
  languageCode: z.string().optional(),
  isWelcomeTemplate: z.boolean().optional(),
  isReportTemplate: z.boolean().optional(),
});

// Owner/admin only (gated in the route) — records an already-approved
// Meta template name, doesn't create or submit one.
export const createTemplate = asyncHandler(async (req, res) => {
  const body = upsertSchema.parse(req.body);
  res.json({ template: await upsertTemplate(body) });
});
