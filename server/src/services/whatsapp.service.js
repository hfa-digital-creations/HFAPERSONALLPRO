import { env } from '../config/env.js';
import { query } from '../config/db.js';

// Plain fetch wrappers over the Graph API, same style as meta.service.js
// (no third-party WhatsApp SDK — this app hand-rolls provider calls
// elsewhere too, e.g. gemini.provider.js/ollama.provider.js). Pinned to
// a specific API version so a Meta-side bump can't silently change
// behavior underneath this.
const GRAPH_BASE = () => `https://graph.facebook.com/${env.whatsapp.graphApiVersion}`;
const OAUTH_DIALOG_BASE = () => `https://www.facebook.com/${env.whatsapp.graphApiVersion}/dialog/oauth`;

// Scopes needed to list/manage the connected WhatsApp Business Account
// and its phone numbers, and to send/receive messages. No ads/leads
// scopes here — WhatsApp Embedded Signup is a separate consent screen
// from the Meta Ads connect flow even though both go through the same
// Meta App.
const OAUTH_SCOPES = ['whatsapp_business_management', 'whatsapp_business_messaging', 'business_management'].join(',');

class WhatsAppApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'WhatsAppApiError';
    this.details = details;
  }
}

async function graphFetchUrl(url, { method = 'GET', body } = {}) {
  const res = await fetch(url, {
    method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new WhatsAppApiError(data.error?.message || `Graph API request failed (${res.status})`, data.error);
  }
  return data;
}

async function graphFetch(pathAndQuery, opts) {
  return graphFetchUrl(`${GRAPH_BASE()}${pathAndQuery}`, opts);
}

function requireAppCredentials() {
  if (!env.meta.appId || !env.meta.appSecret || !env.whatsapp.redirectUri) {
    throw new Error('WhatsApp is not configured — set META_APP_ID, META_APP_SECRET, and WHATSAPP_REDIRECT_URI.');
  }
}

// Reuses the same Meta App as Meta Ads (env.meta.appId/appSecret) — only
// the redirect_uri and scope differ, since WhatsApp Embedded Signup is a
// separate OAuth dialog against that same app.
export function getOAuthDialogUrl(state) {
  requireAppCredentials();
  const params = new URLSearchParams({
    client_id: env.meta.appId,
    redirect_uri: env.whatsapp.redirectUri,
    state,
    scope: OAUTH_SCOPES,
    response_type: 'code',
  });
  return `${OAUTH_DIALOG_BASE()}?${params.toString()}`;
}

export async function exchangeCodeForToken(code) {
  requireAppCredentials();
  const params = new URLSearchParams({
    client_id: env.meta.appId,
    client_secret: env.meta.appSecret,
    redirect_uri: env.whatsapp.redirectUri,
    code,
  });
  const data = await graphFetch(`/oauth/access_token?${params.toString()}`);
  return data.access_token;
}

// WhatsApp Cloud API system-user tokens issued via Embedded Signup are
// already long-lived (not the ~1-2h short-lived tokens Meta Ads' user
// login flow returns) — no separate long-lived-exchange step needed,
// unlike meta.service.js's exchangeForLongLivedToken().
export async function getMe(accessToken) {
  const data = await graphFetch(`/me?fields=id,name&access_token=${encodeURIComponent(accessToken)}`);
  return { metaUserId: data.id, name: data.name };
}

export async function listOwnedWabas(businessId, accessToken) {
  const data = await graphFetch(
    `/${businessId}/owned_whatsapp_business_accounts?fields=id,name&access_token=${encodeURIComponent(accessToken)}`
  );
  return (data.data || []).map((w) => ({ wabaId: w.id, name: w.name }));
}

export async function listPhoneNumbers(wabaId, accessToken) {
  const data = await graphFetch(
    `/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status&access_token=${encodeURIComponent(accessToken)}`
  );
  return (data.data || []).map((p) => ({
    phoneNumberId: p.id,
    displayPhoneNumber: p.display_phone_number || null,
    verifiedName: p.verified_name || null,
    qualityRating: p.quality_rating || null,
    codeVerificationStatus: p.code_verification_status || null,
  }));
}

// This app's OAuth connect flow (whatsappAuth.controller.js) never
// called this — the exact same step Meta Ads' subscribePageToWebhook()
// (meta.service.js) already does for page leadgen webhooks — so no
// connected WABA has ever actually been subscribed to receive real
// webhook events from Meta. Everything verified since Phase 54 (inbound
// AI replies, delivery-status updates) was proven correct against
// fabricated test payloads only; real Meta-initiated webhooks were
// silently never arriving. Not fatal if it fails — callers should log
// and continue, same as the Meta Ads precedent.
export async function subscribeWabaToApp(wabaId, accessToken) {
  await graphFetch(`/${wabaId}/subscribed_apps?access_token=${encodeURIComponent(accessToken)}`, { method: 'POST' });
}

// Meta's own ground truth for what's actually approved to send on a
// given WABA — the local whatsapp_templates table only ever records
// what a human *typed*, with no verification it exists or is spelled/
// cased correctly, which is exactly how a real send hit
// "(#132001) Template name does not exist in the translation": the
// account being sent from had zero approved templates at all, and
// nothing before this caught that until Meta's API rejected the send.
export async function listWabaTemplates(wabaId, accessToken) {
  const data = await graphFetch(
    `/${wabaId}/message_templates?fields=name,language,status,category,components&access_token=${encodeURIComponent(accessToken)}`
  );
  return (data.data || []).map((t) => {
    const bodyComponent = (t.components || []).find((c) => c.type === 'BODY');
    // A template's BODY text can contain positional {{1}}, {{2}}...
    // variables Meta requires filled in on every send (the exact gap
    // that produced "(#132000) Number of parameters does not match" —
    // there was previously no way to even know a template needed one).
    const paramCount = bodyComponent ? new Set(bodyComponent.text?.match(/\{\{\d+\}\}/g) || []).size : 0;
    return {
      name: t.name,
      language: t.language,
      status: t.status,
      category: t.category,
      bodyText: bodyComponent?.text || null,
      paramCount,
    };
  });
}

// Free-form text — only deliverable inside an active 24-hour customer
// service window (the recipient messaged first). Outside that window,
// Meta silently rejects it — callers wanting a cold first contact must
// use sendTemplateMessage() instead.
export async function sendTextMessage({ phoneNumberId, accessToken, to, body }) {
  const data = await graphFetchUrl(`${GRAPH_BASE()}/${phoneNumberId}/messages`, {
    method: 'POST',
    body: {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { body },
      access_token: accessToken,
    },
  });
  return { waMessageId: data.messages?.[0]?.id || null };
}

// Required for any business-initiated first contact. `hello_world` is
// Meta's default sample template, pre-approved on every WABA with zero
// setup — used by Phase 54's manual test-send so the pipeline is
// testable before any custom template exists/is approved.
export async function sendTemplateMessage({ phoneNumberId, accessToken, to, templateName, languageCode = 'en_US', params = [] }) {
  const data = await graphFetchUrl(`${GRAPH_BASE()}/${phoneNumberId}/messages`, {
    method: 'POST',
    body: {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: templateName,
        language: { code: languageCode },
        ...(params.length ? { components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] } : {}),
      },
      access_token: accessToken,
    },
  });
  return { waMessageId: data.messages?.[0]?.id || null };
}

// Normalizes one webhook `entry[].changes[].value` object (for the
// 'messages' field) into the shape whatsappWebhook.controller.js persists.
// Meta's inbound-message and delivery-status payloads are structurally
// different, so this only handles the former — status updates are read
// directly off `value.statuses` by the controller since there's nothing
// to normalize beyond picking fields.
export function parseInboundMessage(value) {
  const msg = value.messages?.[0];
  if (!msg) return null;
  return {
    waMessageId: msg.id,
    from: msg.from,
    body: msg.text?.body || null,
    type: msg.type,
    timestamp: msg.timestamp ? new Date(Number(msg.timestamp) * 1000) : null,
  };
}

// The connected default send-from number + its decryptable token —
// duplicated in 3 call sites before this extraction (whatsappMessages
// .controller.js's manual test-send, whatsappConversation.service.js's
// conversation-reply send, and now leadWelcome.service.js's welcome
// send); pulled into the one shared place all three actually reuse.
export async function getDefaultPhoneNumberWithToken() {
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

// Makes phoneNumberId the sole is_default=true row (globally, not
// per-account — see the is_default bug fixed in whatsappAuth.controller.js).
// Only a number on a still-active account is eligible, so a revoked
// account's number can never accidentally become the send target.
// Returns the updated row, or null if the number doesn't exist / its
// account isn't active.
export async function setDefaultPhoneNumber(phoneNumberId) {
  await query(`UPDATE whatsapp_phone_numbers SET is_default = false WHERE is_default = true`);
  const { rows } = await query(
    `UPDATE whatsapp_phone_numbers pn SET is_default = true
     FROM whatsapp_accounts a
     WHERE pn.id = $1 AND a.id = pn.whatsapp_account_id AND a.status = 'active'
     RETURNING pn.*`,
    [phoneNumberId]
  );
  return rows[0] || null;
}

// Called when an account is disconnected — its own numbers can never
// stay is_default (they'd point getDefaultPhoneNumberWithToken() at a
// revoked account's number, since that function's own JOIN would then
// just return nothing). If the disconnected account held the only
// default, auto-promotes the most-recently-connected number on any
// other still-active account, so sending self-heals instead of quietly
// breaking until someone finds the (previously nonexistent) set-default
// endpoint.
export async function clearDefaultForAccount(whatsappAccountId) {
  const { rows: cleared } = await query(
    `UPDATE whatsapp_phone_numbers SET is_default = false WHERE whatsapp_account_id = $1 AND is_default = true RETURNING id`,
    [whatsappAccountId]
  );
  if (cleared.length === 0) return; // that account wasn't holding the default — nothing to promote

  await query(
    `UPDATE whatsapp_phone_numbers pn SET is_default = true
     FROM whatsapp_accounts a
     WHERE pn.id = (
       SELECT pn2.id FROM whatsapp_phone_numbers pn2
       JOIN whatsapp_accounts a2 ON a2.id = pn2.whatsapp_account_id AND a2.status = 'active'
       WHERE pn2.whatsapp_account_id != $1
       ORDER BY pn2.connected_at DESC LIMIT 1
     ) AND a.id = pn.whatsapp_account_id`,
    [whatsappAccountId]
  );
}

export { WhatsAppApiError };
