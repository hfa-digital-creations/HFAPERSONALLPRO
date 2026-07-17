import { env } from '../config/env.js';

// Plain fetch wrappers over the Graph API — matching this app's existing
// style (gemini.provider.js / ollama.provider.js both hand-roll fetch
// calls rather than pulling in a third-party SDK). Pinned to a specific
// API version (env.meta.graphApiVersion, default v25.0 — confirmed
// current via a live doc check at implementation time, not guessed) so a
// Meta-side version bump can't silently change behavior underneath this.
const GRAPH_BASE = () => `https://graph.facebook.com/${env.meta.graphApiVersion}`;
const OAUTH_DIALOG_BASE = () => `https://www.facebook.com/${env.meta.graphApiVersion}/dialog/oauth`;

// Scopes needed for the core pipeline: list pages, read their leadgen
// forms/leads, read ad account/business metadata for the connection
// wizard. Campaign-level insights (a later phase) will need
// ads_read/ads_management added when that phase actually uses them —
// not requested here since an app shouldn't ask for permissions it
// doesn't yet use.
const OAUTH_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_metadata',
  'leads_retrieval',
  'business_management',
  'ads_read',
].join(',');

class MetaApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'MetaApiError';
    this.details = details;
  }
}

async function graphFetch(pathAndQuery, { method = 'GET', body } = {}) {
  const url = `${GRAPH_BASE()}${pathAndQuery}`;
  const res = await fetch(url, {
    method,
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new MetaApiError(data.error?.message || `Graph API request failed (${res.status})`, data.error);
  }
  return data;
}

function requireAppCredentials() {
  if (!env.meta.appId || !env.meta.appSecret || !env.meta.redirectUri) {
    throw new Error('Meta Ads is not configured — set META_APP_ID, META_APP_SECRET, and META_REDIRECT_URI.');
  }
}

export function getOAuthDialogUrl(state) {
  requireAppCredentials();
  const params = new URLSearchParams({
    client_id: env.meta.appId,
    redirect_uri: env.meta.redirectUri,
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
    redirect_uri: env.meta.redirectUri,
    code,
  });
  const data = await graphFetch(`/oauth/access_token?${params.toString()}`);
  return data.access_token;
}

// A short-lived user token (~1-2h) exchanged for a long-lived one (~60
// days) — page tokens derived from a long-lived user token (via
// getPages() below) inherit that long lifetime instead of expiring hourly.
export async function exchangeForLongLivedToken(shortLivedToken) {
  requireAppCredentials();
  const params = new URLSearchParams({
    grant_type: 'fb_exchange_token',
    client_id: env.meta.appId,
    client_secret: env.meta.appSecret,
    fb_exchange_token: shortLivedToken,
  });
  const data = await graphFetch(`/oauth/access_token?${params.toString()}`);
  return { accessToken: data.access_token, expiresInSeconds: data.expires_in };
}

export async function getMe(accessToken) {
  const data = await graphFetch(`/me?fields=id,name&access_token=${encodeURIComponent(accessToken)}`);
  return { metaUserId: data.id, name: data.name };
}

export async function getPages(userAccessToken) {
  const data = await graphFetch(
    `/me/accounts?fields=id,name,category,access_token,instagram_business_account&access_token=${encodeURIComponent(userAccessToken)}`
  );
  return (data.data || []).map((p) => ({
    pageId: p.id,
    name: p.name,
    category: p.category || null,
    accessToken: p.access_token,
    instagramBusinessAccountId: p.instagram_business_account?.id || null,
  }));
}

export async function getBusinesses(userAccessToken) {
  const data = await graphFetch(`/me/businesses?fields=id,name&access_token=${encodeURIComponent(userAccessToken)}`);
  return (data.data || []).map((b) => ({ businessId: b.id, name: b.name }));
}

export async function getAdAccounts(userAccessToken) {
  const data = await graphFetch(
    `/me/adaccounts?fields=id,name,currency,timezone_name,account_status&access_token=${encodeURIComponent(userAccessToken)}`
  );
  return (data.data || []).map((a) => ({
    adAccountId: a.id,
    name: a.name,
    currency: a.currency || null,
    timezone: a.timezone_name || null,
    status: a.account_status != null ? String(a.account_status) : null,
  }));
}

export async function getPageLeadForms(pageId, pageAccessToken) {
  const data = await graphFetch(
    `/${pageId}/leadgen_forms?fields=id,name,status,questions&access_token=${encodeURIComponent(pageAccessToken)}`
  );
  return (data.data || []).map((f) => ({
    formId: f.id,
    name: f.name,
    status: f.status || null,
    questions: f.questions || [],
  }));
}

// campaign_name/ad_name are requested directly on the leadgen object —
// Meta supports this without a separate campaign sync (confirmed via
// docs). adset_name is not reliably available the same way, so only
// adset_id is requested for it; the name stays null until a later phase
// syncs ad-set entities.
const LEADGEN_FIELDS =
  'id,created_time,field_data,ad_id,ad_name,adset_id,campaign_id,campaign_name,form_id,page_id';

export async function getLeadgenLead(leadgenId, pageAccessToken) {
  const data = await graphFetch(`/${leadgenId}?fields=${LEADGEN_FIELDS}&access_token=${encodeURIComponent(pageAccessToken)}`);
  return data;
}

export async function subscribePageToWebhook(pageId, pageAccessToken) {
  await graphFetch(
    `/${pageId}/subscribed_apps?subscribed_fields=leadgen&access_token=${encodeURIComponent(pageAccessToken)}`,
    { method: 'POST' }
  );
}

// Manual/on-demand sync — pulls recent leads for a form directly, same
// field set as the webhook path so both go through one shared mapper.
export async function getFormLeads(formId, pageAccessToken, { limit = 100 } = {}) {
  const data = await graphFetch(
    `/${formId}/leads?fields=${LEADGEN_FIELDS}&limit=${limit}&access_token=${encodeURIComponent(pageAccessToken)}`
  );
  return data.data || [];
}

export { MetaApiError };
