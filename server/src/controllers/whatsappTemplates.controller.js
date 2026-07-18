import { z } from 'zod';
import { listTemplates, upsertTemplate } from '../services/whatsappTemplates.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getTemplates = asyncHandler(async (req, res) => {
  res.json({ templates: await listTemplates() });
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
