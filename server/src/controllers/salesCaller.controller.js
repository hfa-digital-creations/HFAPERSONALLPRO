import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { getEffectiveOrganizationId } from '../services/permissions.service.js';
import { env } from '../config/env.js';
import { streamMediaForPlayback } from '../services/storage.service.js';
import {
  SALES_VOICES,
  getSalesCallerSettings,
  saveSalesCallerSettings,
  createSalesCall,
  listSalesCalls,
  getSalesCall,
  getCallByToken,
  callLinkFor,
} from '../services/salesCaller.service.js';

function requireOrg(req) {
  const organizationId = getEffectiveOrganizationId(req);
  if (!organizationId) throw new ApiError(400, 'Pick an organization first (View as Organization).');
  return organizationId;
}

// Public address (the Cloudflare Pages site) when available, so the link opens on the client's phone.
const callLink = (token) => callLinkFor(token);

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
    const organizationId = requireOrg(req);
    const call = await createSalesCall({ organizationId, createdBy: req.user.id, ...body });
    // A client call link goes out straight away from the CRM's connected
    // WhatsApp number (not the user's own WhatsApp app).
    const whatsapp = call.mode === 'web_link' ? await sendCallLinkOnWhatsapp(call, organizationId) : null;
    res.status(201).json({ call: { ...call, link: callLink(call.link_token) }, whatsapp });
  } catch (err) {
    if (err.status === 404) throw new ApiError(404, 'Client not found');
    throw err;
  }
});

/** Sends the call link to the call's client through the CRM's connected WhatsApp. */
async function sendCallLinkOnWhatsapp(call, organizationId) {
  try {
    const settings = await getSalesCallerSettings(organizationId);
    const { rows } = await (await import('../config/db.js')).query('SELECT name FROM clients WHERE id = $1', [call.client_id]);
    const first = String(rows[0]?.name || '').split(' ')[0];
    const text = `Vanakkam${first ? ` ${first}` : ''}! ${settings.agent_name || 'Our team'} from our team would love to understand your requirement. Tap this link to talk now — free, right from your phone's browser, no app needed:
${callLink(call.link_token)}`;
    const wa = await import('../services/whatsappWeb.service.js');
    const { chat, account } = await wa.getOrCreateChatForClient(call.client_id);
    await wa.sendMessage({ accountId: account.id, chatId: chat.id, body: text, senderType: 'ai' });
    return { sent: true, to: account.phone_number || null };
  } catch (err) {
    return { sent: false, error: err.message };
  }
}

export const sendCallLink = asyncHandler(async (req, res) => {
  const organizationId = requireOrg(req);
  const call = await getSalesCall(req.params.id, organizationId);
  if (!call) throw new ApiError(404, 'Not found');
  if (call.mode !== 'web_link' || !call.client_id) throw new ApiError(400, 'Only a client call link can be sent.');
  const result = await sendCallLinkOnWhatsapp(call, organizationId);
  if (!result.sent) throw new ApiError(502, `WhatsApp could not send it: ${result.error}`);
  res.json(result);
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
  // Played inside the page (and saved from there by its Download button).
  await streamMediaForPlayback(call.recording_key, res, 'audio/wav');
});
