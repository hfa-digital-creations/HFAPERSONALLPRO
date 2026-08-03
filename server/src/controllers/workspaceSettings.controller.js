import { z } from 'zod';
import {
  getWhatsappAutonomyMode,
  setWhatsappAutonomyMode,
  getQuotationSendMode,
  setQuotationSendMode,
  getGstSettings,
  setGstSettings,
  getExecutiveReportSettings,
  setExecutiveReportSettings,
} from '../services/workspaceSettings.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getSettings = asyncHandler(async (req, res) => {
  const [whatsappAutonomyMode, quotationSendMode, gst, executiveReport] = await Promise.all([
    getWhatsappAutonomyMode(),
    getQuotationSendMode(),
    getGstSettings(),
    getExecutiveReportSettings(),
  ]);
  res.json({
    whatsappAutonomyMode,
    quotationSendMode,
    gstEnabled: gst.enabled,
    gstPercentage: Number(gst.percentage),
    executiveReport,
  });
});

const updateSchema = z.object({
  whatsappAutonomyMode: z.enum(['draft_and_approve', 'fully_autonomous']).optional(),
  quotationSendMode: z.enum(['manual_send', 'auto_send']).optional(),
  gstEnabled: z.boolean().optional(),
  gstPercentage: z.number().min(0).max(100).optional(),
  executiveReportPhone: z.string().min(8).optional(),
  executiveReportTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:mm, 24-hour')
    .optional(),
});

// Owner/admin only (gated in the route, not here) — whatsappAutonomyMode
// and quotationSendMode each flip whether the AI can act on real leads
// with no human in the loop (a chat reply vs. a priced quotation PDF —
// different enough consequences to be controlled separately, see
// 059_ai_quotations.sql); the report fields are lower stakes but
// grouped in the same resource since all of these are "workspace
// settings," not separate ones.
export const updateSettings = asyncHandler(async (req, res) => {
  const body = updateSchema.parse(req.body);

  if (body.whatsappAutonomyMode) await setWhatsappAutonomyMode(body.whatsappAutonomyMode);
  if (body.quotationSendMode) await setQuotationSendMode(body.quotationSendMode);
  if (body.gstEnabled !== undefined || body.gstPercentage !== undefined) {
    const current = await getGstSettings();
    await setGstSettings({
      enabled: body.gstEnabled ?? current.enabled,
      percentage: body.gstPercentage ?? current.percentage,
    });
  }
  if (body.executiveReportPhone || body.executiveReportTime) {
    const current = await getExecutiveReportSettings();
    await setExecutiveReportSettings({
      phone: body.executiveReportPhone ?? current.phone,
      time: body.executiveReportTime ?? current.time,
    });
  }

  const [whatsappAutonomyMode, quotationSendMode, gst, executiveReport] = await Promise.all([
    getWhatsappAutonomyMode(),
    getQuotationSendMode(),
    getGstSettings(),
    getExecutiveReportSettings(),
  ]);
  res.json({
    whatsappAutonomyMode,
    quotationSendMode,
    gstEnabled: gst.enabled,
    gstPercentage: Number(gst.percentage),
    executiveReport,
  });
});
