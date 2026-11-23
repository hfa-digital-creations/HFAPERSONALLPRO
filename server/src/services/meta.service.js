import crypto from 'node:crypto';
import { env } from '../config/env.js';

// Plain fetch wrappers over the Graph API — matching this app's existing
// style (gemini.provider.js / ollama.provider.js both hand-roll fetch
// calls rather than pulling in a third-party SDK). Pinned to a specific
// API version (env.meta.graphApiVersion, default v25.0 — confirmed
// current via a live doc check at implementation time, not guessed) so a
// Meta-side version bump can't silently change behavior underneath this.
const GRAPH_BASE = () => `https://graph.facebook.com/${env.meta.graphApiVersion}`;
const OAUTH_DIALOG_BASE = () => `https://www.facebook.com/${env.meta.graphApiVersion}/dialog/oauth`;

// Scopes needed for the core pipeline plus campaign/insights reads
// (Phase 48): list pages, read their leadgen forms/leads, read ad
// account/business metadata, and read campaign/ad-set/ad entities +
// performance via ads_read. ads_management + pages_manage_ads power the
// Campaign Manager (metaManage.service.js) — creating and editing
// campaigns, ad sets, creatives and ads. Existing connections need one
// reconnect to grant them.
const OAUTH_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_metadata',
  'pages_manage_ads',
  'leads_retrieval',
  'business_management',
  'ads_read',
  'ads_management',
  // AI Company content agent: publish posts/reels to the page and its Instagram.
  'pages_manage_posts',
  'instagram_basic',
  'instagram_content_publish',
].join(',');

class MetaApiError extends Error {
  constructor(message, details) {
    super(message);
    this.name = 'MetaApiError';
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
    throw new MetaApiError(data.error?.message || `Graph API request failed (${res.status})`, data.error);
  }
  return data;
}

async function graphFetch(pathAndQuery, opts) {
  return graphFetchUrl(`${GRAPH_BASE()}${pathAndQuery}`, opts);
}

// Follows Graph API cursor pagination (paging.next is a complete URL)
// until exhausted or maxPages is hit — a safety cap so one manual sync
// click can't trigger unbounded API calls against a huge account. 20
// pages * up to 100/page = 2000 rows per entity type per sync, well
// above what a single-tenant account's campaign/ad-set/ad counts
// should reach.
async function fetchAllPages(pathAndQuery, { maxPages = 20 } = {}) {
  const results = [];
  let data = await graphFetch(pathAndQuery);
  results.push(...(data.data || []));
  let pages = 1;
  while (data.paging?.next && pages < maxPages) {
    data = await graphFetchUrl(data.paging.next);
    results.push(...(data.data || []));
    pages += 1;
  }
  return results;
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

// Campaign/ad-set/ad sync + insights (Phase 48). All called at the
// ad-account level rather than per-campaign — one paginated call per
// entity type per sync, not N calls per campaign. Uses the long-lived
// USER access token (not a page token) since ad account edges are
// scoped to the user/business, not a page.
export async function getCampaigns(adAccountId, userAccessToken, { limit = 100 } = {}) {
  const fields = 'id,name,status,objective,buying_type,daily_budget,lifetime_budget,start_time,stop_time,created_time';
  const rows = await fetchAllPages(
    `/${adAccountId}/campaigns?fields=${fields}&limit=${limit}&access_token=${encodeURIComponent(userAccessToken)}`
  );
  return rows.map((c) => ({
    campaignId: c.id,
    name: c.name,
    status: c.status || null,
    objective: c.objective || null,
    buyingType: c.buying_type || null,
    dailyBudget: c.daily_budget != null ? Number(c.daily_budget) : null,
    lifetimeBudget: c.lifetime_budget != null ? Number(c.lifetime_budget) : null,
    startTime: c.start_time || null,
    stopTime: c.stop_time || null,
    createdTime: c.created_time || null,
  }));
}

export async function getAdSets(adAccountId, userAccessToken, { limit = 100 } = {}) {
  const fields =
    'id,campaign_id,name,status,daily_budget,lifetime_budget,optimization_goal,billing_event,start_time,end_time,created_time';
  const rows = await fetchAllPages(
    `/${adAccountId}/adsets?fields=${fields}&limit=${limit}&access_token=${encodeURIComponent(userAccessToken)}`
  );
  return rows.map((s) => ({
    adSetId: s.id,
    campaignId: s.campaign_id,
    name: s.name,
    status: s.status || null,
    dailyBudget: s.daily_budget != null ? Number(s.daily_budget) : null,
    lifetimeBudget: s.lifetime_budget != null ? Number(s.lifetime_budget) : null,
    optimizationGoal: s.optimization_goal || null,
    billingEvent: s.billing_event || null,
    startTime: s.start_time || null,
    endTime: s.end_time || null,
    createdTime: s.created_time || null,
  }));
}

export async function getAds(adAccountId, userAccessToken, { limit = 100 } = {}) {
  const fields = 'id,adset_id,campaign_id,name,status,created_time';
  const rows = await fetchAllPages(
    `/${adAccountId}/ads?fields=${fields}&limit=${limit}&access_token=${encodeURIComponent(userAccessToken)}`
  );
  return rows.map((a) => ({
    adId: a.id,
    adSetId: a.adset_id,
    campaignId: a.campaign_id,
    name: a.name,
    status: a.status || null,
    createdTime: a.created_time || null,
  }));
}

// level=campaign + time_increment=1 on the ad account's own insights edge
// returns one row per (campaign, day) for every campaign in the account
// in a single paginated call — not one insights call per campaign. An
// account with 50 campaigns over a 30-day window still costs ~1-2
// requests here, not 50.
export async function getCampaignInsights(adAccountId, userAccessToken, { since, until, limit = 100 } = {}) {
  const fields = 'campaign_id,spend,impressions,reach,clicks,date_start,date_stop';
  const timeRange = encodeURIComponent(JSON.stringify({ since, until }));
  const rows = await fetchAllPages(
    `/${adAccountId}/insights?level=campaign&time_increment=1&fields=${fields}&time_range=${timeRange}&limit=${limit}&access_token=${encodeURIComponent(userAccessToken)}`
  );
  return rows.map((r) => ({
    campaignId: r.campaign_id,
    date: r.date_start, // time_increment=1 => date_start === date_stop
    spend: Number(r.spend || 0),
    impressions: Number(r.impressions || 0),
    reach: Number(r.reach || 0),
    clicks: Number(r.clicks || 0),
  }));
}

function base64UrlDecode(str) {
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
}

// Meta's "Data Deletion Request" / deauthorize callback format — a
// signed_request POST body, distinct from the leadgen webhook's
// X-Hub-Signature-256 header scheme above but the same underlying idea
// (HMAC-SHA256 over something Meta and this app both derive from
// META_APP_SECRET, constant-time compared). Documented at
// https://developers.facebook.com/docs/facebook-login/guides/data-deletion.
export function parseSignedRequest(signedRequest) {
  requireAppCredentials();
  const [encodedSig, encodedPayload] = String(signedRequest || '').split('.');
  if (!encodedSig || !encodedPayload) throw new Error('Malformed signed_request.');

  const data = JSON.parse(base64UrlDecode(encodedPayload).toString('utf8'));
  if (String(data.algorithm).toUpperCase() !== 'HMAC-SHA256') {
    throw new Error(`Unsupported signed_request algorithm: ${data.algorithm}`);
  }

  const expectedSig = crypto.createHmac('sha256', env.meta.appSecret).update(encodedPayload).digest();
  const actualSig = base64UrlDecode(encodedSig);
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    throw new Error('Invalid signed_request signature.');
  }
  return data;
}

export { MetaApiError };
