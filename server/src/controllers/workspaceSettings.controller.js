import { z } from 'zod';
import {
  getWhatsappAutonomyMode,
  setWhatsappAutonomyMode,
  getExecutiveReportSettings,
  setExecutiveReportSettings,
} from '../services/workspaceSettings.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getSettings = asyncHandler(async (req, res) => {
  const [whatsappAutonomyMode, executiveReport] = await Promise.all([
    getWhatsappAutonomyMode(),
    getExecutiveReportSettings(),
  ]);
  res.json({ whatsappAutonomyMode, executiveReport });
});

const updateSchema = z.object({
  whatsappAutonomyMode: z.enum(['draft_and_approve', 'fully_autonomous']).optional(),
  executiveReportPhone: z.string().min(8).optional(),
  executiveReportTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm, 24-hour')
    .optional(),
});

// Owner/admin only (gated in the route, not here) — whatsappAutonomyMode
// flips whether the AI can message real leads with no human in the loop,
// the highest-stakes setting this app has; the report fields are lower
// stakes (who gets a daily digest, and when) but grouped in the same
// resource since both are "workspace settings," not two separate ones.
export const updateSettings = asyncHandler(async (req, res) => {
  const body = updateSchema.parse(req.body);

  if (body.whatsappAutonomyMode) await setWhatsappAutonomyMode(body.whatsappAutonomyMode);
  if (body.executiveReportPhone || body.executiveReportTime) {
    const current = await getExecutiveReportSettings();
    await setExecutiveReportSettings({
      phone: body.executiveReportPhone ?? current.phone,
      time: body.executiveReportTime ?? current.time,
    });
  }

  const [whatsappAutonomyMode, executiveReport] = await Promise.all([
    getWhatsappAutonomyMode(),
    getExecutiveReportSettings(),
  ]);
  res.json({ whatsappAutonomyMode, executiveReport });
});
