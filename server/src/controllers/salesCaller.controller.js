import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';
import { env } from '../config/env.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import {
  SALES_VOICES,
  getSalesCallerSettings,
  saveSalesCallerSettings,
  createSalesCall,
  listSalesCalls,
  getSalesCall,
  getCallByToken,
} from '../services/salesCaller.service.js';

function requireOrg(req) {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'Pick an organization first (View as Organization).');
  return organizationId;
}

const callLink = (token) => `${env.clientUrl.replace(/\/$/, '')}/call/${token}`;

export const getSettings = asyncHandler(async (req, res) => {
  const settings = await getSalesCallerSettings(requireOrg(req));
  res.json({ settings, voices: SALES_VOICES });
});

const settingsSchema = z.object({
  agentName: z.string().trim().min(1).max(60),
  voice: z.enum(SALES_VOICES),
  language: z.enum(['ta', 'en', 'auto']),
  pitchNotes: z.string().max(4000).optional().nullable(),
});

export const updateSettings = asyncHandler(async (req, res) => {
  const body = settingsSchema.parse(req.body);
  res.json({ settings: await saveSalesCallerSettings(requireOrg(req), body) });
});

export const listCalls = asyncHandler(async (req, res) => {
  const calls = await listSalesCalls(requireOrg(req));
  res.json({ calls: calls.map((c) => ({ ...c, link: c.mode === 'web_link' ? callLink(c.link_token) : null, link_token: c.mode === 'practice' ? c.link_token : undefined })) });
});

const createSchema = z.object({
  mode: z.enum(['practice', 'web_link']),
  clientId: z.string().uuid().optional(),
  objective: z.string().max(1000).optional(),
});

export const createCall = asyncHandler(async (req, res) => {
  const body = createSchema.parse(req.body);
  if (body.mode === 'web_link' && !body.clientId) throw new ApiError(400, 'Choose a client for a call link.');
  try {
    const call = await createSalesCall({ organizationId: requireOrg(req), createdBy: req.user.id, ...body });
    res.status(201).json({ call: { ...call, link: callLink(call.link_token) } });
  } catch (err) {
    if (err.status === 404) throw new ApiError(404, 'Client not found');
    throw err;
  }
});

export const getCall = asyncHandler(async (req, res) => {
  const call = await getSalesCall(req.params.id, requireOrg(req));
  if (!call) throw new ApiError(404, 'Not found');
  res.json({ call: { ...call, link: callLink(call.link_token) } });
});

/** Public — the client's call page. Reveals only who is calling. */
export const getPublicCall = asyncHandler(async (req, res) => {
  const call = await getCallByToken(req.params.token);
  if (!call) throw new ApiError(404, 'This call link has expired or is invalid.');
  const settings = await getSalesCallerSettings(call.organization_id);
  res.json({
    call: {
      agentName: settings.agent_name,
      organizationName: call.organization_name,
      clientName: call.client_name && call.client_name !== 'New WhatsApp Lead' ? call.client_name : null,
      language: settings.language,
      practice: call.mode === 'practice',
    },
  });
});

/** The call's audio recording (WAV, both voices). */
export const getCallRecording = asyncHandler(async (req, res) => {
  const call = await getSalesCall(req.params.id, requireOrg(req));
  if (!call?.recording_key) throw new ApiError(404, 'No recording for this call');
  const name = (call.client_name || (call.mode === 'practice' ? 'practice' : 'client')).replace(/[^\w-]+/g, '-');
  await streamObjectToResponse(call.recording_key, res, { filename: `sales-call-${name}-${call.id.slice(0, 8)}.wav`, contentType: 'audio/wav' });
});
