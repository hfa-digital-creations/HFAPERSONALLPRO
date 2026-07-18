import { z } from 'zod';
import { getWhatsappAutonomyMode, setWhatsappAutonomyMode } from '../services/workspaceSettings.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getSettings = asyncHandler(async (req, res) => {
  res.json({ whatsappAutonomyMode: await getWhatsappAutonomyMode() });
});

const updateSchema = z.object({
  whatsappAutonomyMode: z.enum(['draft_and_approve', 'fully_autonomous']),
});

// Owner/admin only (gated in the route, not here) — this flips whether
// the AI can message real leads on WhatsApp with no human in the loop,
// the highest-stakes setting this app has.
export const updateSettings = asyncHandler(async (req, res) => {
  const body = updateSchema.parse(req.body);
  const settings = await setWhatsappAutonomyMode(body.whatsappAutonomyMode);
  res.json({ whatsappAutonomyMode: settings.whatsapp_autonomy_mode });
});
