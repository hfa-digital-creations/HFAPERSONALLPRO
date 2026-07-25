import { z } from 'zod';
import { query } from '../config/db.js';
import { decrypt } from '../services/encryption.service.js';
import { getCampaigns, getAdSets, getAds, getCampaignInsights } from '../services/meta.service.js';
import { logSync } from './metaAuth.controller.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');
const MS_PER_DAY = 86400000;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

// Sync is API-bound (each day of range costs real Graph API work), so a
// manual click is capped at 90 days — a larger backfill is just a couple
// of explicit-range re-runs, not a reason to let one click run unbounded.
function resolveSyncRange({ since, until }) {
  const resolvedUntil = until || todayIso();
  const resolvedSince = since || new Date(new Date(`${resolvedUntil}T00:00:00Z`).getTime() - 29 * MS_PER_DAY).toISOString().slice(0, 10);
  if (new Date(resolvedUntil) < new Date(resolvedSince)) throw new ApiError(400, '`until` must not be before `since`.');
  if ((new Date(resolvedUntil) - new Date(resolvedSince)) / MS_PER_DAY > 90) {
    throw new ApiError(400, 'Date range too large for one sync — please sync in windows of 90 days or fewer.');
  }
  return { since: resolvedSince, until: resolvedUntil };
}

// Analytics is a read against already-synced rows, not an API call — no
// cap needed beyond a sane default.
function resolveAnalyticsRange({ since, until }) {
  const resolvedUntil = until || todayIso();
  const resolvedSince = since || new Date(new Date(`${resolvedUntil}T00:00:00Z`).getTime() - 29 * MS_PER_DAY).toISOString().slice(0, 10);
  if (new Date(resolvedUntil) < new Date(resolvedSince)) throw new ApiError(400, '`until` must not be before `since`.');
  return { since: resolvedSince, until: resolvedUntil };
}

const syncBodySchema = z.object({ since: isoDate.optional(), until: isoDate.optional() });

// Core sync logic, pulled out of the HTTP handler so the scheduled
// auto-sync job (metaCampaignSync.job.js) can call the exact same code
// path as the manual "Sync Campaigns" button — one implementation, two
// triggers, same as every other "shared core, thin wrappers" pattern in
// this codebase (e.g. whatsappWebConversation.service.js#deliverReply).
// Throws ApiError on any failure — callers decide how to handle it
// (the HTTP handler re-throws to the client, the scheduled job catches
// per-account so one account's failure doesn't block the others).
export async function syncCampaignsForAdAccount(adAccount, { since, until } = {}) {
  const { rows: tokenRows } = await query(
    `SELECT encrypted_token FROM meta_tokens WHERE meta_account_id = $1 AND token_type = 'user' ORDER BY created_at DESC LIMIT 1`,
    [adAccount.meta_account_id]
  );
  if (!tokenRows[0]) throw new ApiError(404, 'No stored access token for this account — reconnect the Meta account.');
  const userAccessToken = decrypt(tokenRows[0].encrypted_token);

  const range = resolveSyncRange({ since, until });
  ({ since, until } = range);

  try {
    const campaigns = await getCampaigns(adAccount.ad_account_id, userAccessToken);
    const campaignIdMap = new Map(); // meta campaign_id -> db uuid
    for (const c of campaigns) {
      const { rows } = await query(
        `INSERT INTO meta_campaigns (ad_account_id, campaign_id, name, status, objective, buying_type, daily_budget, lifetime_budget, start_time, stop_time, created_time)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (campaign_id) DO UPDATE SET name = EXCLUDED.name, status = EXCLUDED.status, objective = EXCLUDED.objective,
           buying_type = EXCLUDED.buying_type, daily_budget = EXCLUDED.daily_budget, lifetime_budget = EXCLUDED.lifetime_budget,
           start_time = EXCLUDED.start_time, stop_time = EXCLUDED.stop_time, synced_at = now()
         RETURNING id, campaign_id`,
        [adAccount.id, c.campaignId, c.name, c.status, c.objective, c.buyingType, c.dailyBudget, c.lifetimeBudget, c.startTime, c.stopTime, c.createdTime]
      );
      campaignIdMap.set(rows[0].campaign_id, rows[0].id);
    }

    const adSets = await getAdSets(adAccount.ad_account_id, userAccessToken);
    const adSetIdMap = new Map();
    for (const s of adSets) {
      const campaignDbId = campaignIdMap.get(s.campaignId);
      if (!campaignDbId) {
        console.warn(`[meta] skipping ad set ${s.adSetId} — parent campaign ${s.campaignId} not synced`);
        continue;
      }
      const { rows } = await query(
        `INSERT INTO meta_ad_sets (campaign_id, ad_set_id, name, status, daily_budget, lifetime_budget, optimization_goal, billing_event, start_time, end_time, created_time)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (ad_set_id) DO UPDATE SET campaign_id = EXCLUDED.campaign_id, name = EXCLUDED.name, status = EXCLUDED.status,
           daily_budget = EXCLUDED.daily_budget, lifetime_budget = EXCLUDED.lifetime_budget, optimization_goal = EXCLUDED.optimization_goal,
           billing_event = EXCLUDED.billing_event, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time, synced_at = now()
         RETURNING id, ad_set_id`,
        [campaignDbId, s.adSetId, s.name, s.status, s.dailyBudget, s.lifetimeBudget, s.optimizationGoal, s.billingEvent, s.startTime, s.endTime, s.createdTime]
      );
      adSetIdMap.set(rows[0].ad_set_id, rows[0].id);
    }

    const ads = await getAds(adAccount.ad_account_id, userAccessToken);
    for (const a of ads) {
      const adSetDbId = adSetIdMap.get(a.adSetId);
      const campaignDbId = campaignIdMap.get(a.campaignId);
      if (!adSetDbId || !campaignDbId) {
        console.warn(`[meta] skipping ad ${a.adId} — parent ad set/campaign not synced`);
        continue;
      }
      await query(
        `INSERT INTO meta_ads (ad_set_id, campaign_id, ad_id, name, status, created_time)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (ad_id) DO UPDATE SET ad_set_id = EXCLUDED.ad_set_id, campaign_id = EXCLUDED.campaign_id, name = EXCLUDED.name, status = EXCLUDED.status, synced_at = now()`,
        [adSetDbId, campaignDbId, a.adId, a.name, a.status, a.createdTime]
      );
    }

    const insights = await getCampaignInsights(adAccount.ad_account_id, userAccessToken, { since, until });
    let insightRows = 0;
    for (const i of insights) {
      const campaignDbId = campaignIdMap.get(i.campaignId);
      if (!campaignDbId) continue;
      await query(
        `INSERT INTO meta_campaign_insights (campaign_id, date, spend, impressions, reach, clicks)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (campaign_id, date) DO UPDATE SET spend = EXCLUDED.spend, impressions = EXCLUDED.impressions,
           reach = EXCLUDED.reach, clicks = EXCLUDED.clicks, synced_at = now()`,
        [campaignDbId, i.date, i.spend, i.impressions, i.reach, i.clicks]
      );
      insightRows += 1;
    }

    // Ad sets are now synced, so meta_leads.ad_set_name (always null since
    // Phase 47 — Meta doesn't return it directly on the leadgen object)
    // can finally be backfilled. Idempotent, self-heals on every future
    // sync as more ad sets get connected.
    const { rowCount: backfilled } = await query(
      `UPDATE meta_leads l SET ad_set_name = s.name
       FROM meta_ad_sets s WHERE l.ad_set_id = s.ad_set_id AND l.ad_set_name IS NULL`
    );

    await logSync(
      adAccount.meta_account_id,
      'campaigns',
      'success',
      `Synced ${campaigns.length} campaign(s), ${adSets.length} ad set(s), ${ads.length} ad(s), ${insightRows} insight-day row(s) for "${adAccount.name}" (${since}–${until}); backfilled ${backfilled} lead ad-set name(s).`
    );

    return { campaigns: campaigns.length, adSets: adSets.length, ads: ads.length, insightDays: insightRows, backfilledLeadAdSetNames: backfilled, range: { since, until } };
  } catch (err) {
    // A Graph API auth error (expired/revoked user token) means every
    // future sync for this meta_account will fail identically until
    // reconnected — flip status here so the UI can surface "reconnect
    // needed" instead of the account silently going stale forever with
    // no visible signal (see the "not showing live data" root cause:
    // there was previously no way to detect this at all).
    if (/OAuthException|Error validating access token|session has expired|invalid.*token/i.test(err.message)) {
      await query(`UPDATE meta_accounts SET status = 'revoked' WHERE id = $1`, [adAccount.meta_account_id]);
    }
    await logSync(adAccount.meta_account_id, 'campaigns', 'failed', err.message);
    throw new ApiError(502, `Campaign sync failed: ${err.message}`);
  }
}

// POST /crm/meta/ad-accounts/:id/sync-campaigns — :id is meta_ad_accounts.id
// (internal uuid, same convention as syncPageLeads's :pageId). Thin HTTP
// wrapper around syncCampaignsForAdAccount — see that function for what
// actually happens.
export const syncCampaigns = asyncHandler(async (req, res) => {
  const { rows: adAccountRows } = await query('SELECT * FROM meta_ad_accounts WHERE id = $1', [req.params.id]);
  const adAccount = adAccountRows[0];
  if (!adAccount) throw new ApiError(404, 'Ad account not found');

  const result = await syncCampaignsForAdAccount(adAccount, syncBodySchema.parse(req.body || {}));
  res.json(result);
});

const analyticsQuerySchema = z.object({
  since: isoDate.optional(),
  until: isoDate.optional(),
  adAccountId: z.string().uuid().optional(),
  campaignId: z.string().uuid().optional(),
  search: z.string().trim().max(150).optional(),
});

function deriveMetrics({ spend, impressions, clicks, leads, conversions }) {
  return {
    ctr: impressions > 0 ? (clicks / impressions) * 100 : null,
    cpc: clicks > 0 ? spend / clicks : null,
    cpm: impressions > 0 ? (spend / impressions) * 1000 : null,
    cpl: leads > 0 ? spend / leads : null,
    conversionRate: leads > 0 ? (conversions / leads) * 100 : null,
  };
}

const FILTERED_CAMPAIGNS_CTE = `
  filtered_campaigns AS (
    SELECT c.id, c.campaign_id, c.name, c.status, c.objective
    FROM meta_campaigns c
    WHERE ($1::uuid IS NULL OR c.ad_account_id = $1)
      AND ($2::uuid IS NULL OR c.id = $2)
      AND ($3::text IS NULL OR c.name ILIKE '%' || $3 || '%')
  )
`;

// Core campaign-analytics query, extracted so metaReports.service.js's
// campaign-performance report can call the exact same real numbers
// (spend/impressions/leads/conversions + derived CTR/CPC/CPM/CPL/conv-
// rate) instead of re-deriving this SQL a second time. getCampaignAnalytics
// below is now a thin req/res wrapper around this. CPL = spend divided
// by meta_leads matched by campaign_id text-equality within range
// (meta_leads was deliberately left un-FK'd to campaigns in Phase 47;
// this keeps that same text-id join rather than retrofitting a FK).
// Conversion Rate = leads whose linked clients.status moved off 'lead'
// (this app's own existing, real definition of "converted") divided by
// total leads.
export async function fetchCampaignAnalytics({ since, until, adAccountId, campaignId, search }) {
  const params = [adAccountId || null, campaignId || null, search || null, since, until];

  const { rows: campaignRows } = await query(
    `WITH ${FILTERED_CAMPAIGNS_CTE},
     insight_agg AS (
       SELECT i.campaign_id, SUM(i.spend) spend, SUM(i.impressions) impressions, SUM(i.reach) reach, SUM(i.clicks) clicks
       FROM meta_campaign_insights i
       JOIN filtered_campaigns fc ON fc.id = i.campaign_id
       WHERE i.date BETWEEN $4 AND $5
       GROUP BY i.campaign_id
     ),
     lead_agg AS (
       SELECT fc.id campaign_id, COUNT(l.id) leads,
              COUNT(l.id) FILTER (WHERE cl.status IS DISTINCT FROM 'lead') conversions
       FROM filtered_campaigns fc
       LEFT JOIN meta_leads l ON l.campaign_id = fc.campaign_id
         AND COALESCE(l.created_time, l.synced_at)::date BETWEEN $4 AND $5
       LEFT JOIN clients cl ON cl.id = l.client_id
       GROUP BY fc.id
     )
     SELECT fc.id, fc.campaign_id, fc.name, fc.status, fc.objective,
            COALESCE(ia.spend, 0) spend, COALESCE(ia.impressions, 0) impressions,
            COALESCE(ia.reach, 0) reach, COALESCE(ia.clicks, 0) clicks,
            COALESCE(la.leads, 0) leads, COALESCE(la.conversions, 0) conversions
     FROM filtered_campaigns fc
     LEFT JOIN insight_agg ia ON ia.campaign_id = fc.id
     LEFT JOIN lead_agg la ON la.campaign_id = fc.id
     ORDER BY spend DESC`,
    params
  );

  const { rows: dailySpendRows } = await query(
    `WITH ${FILTERED_CAMPAIGNS_CTE}
     SELECT i.date::text date, SUM(i.spend) spend, SUM(i.impressions) impressions, SUM(i.reach) reach, SUM(i.clicks) clicks
     FROM meta_campaign_insights i
     JOIN filtered_campaigns fc ON fc.id = i.campaign_id
     WHERE i.date BETWEEN $4 AND $5
     GROUP BY i.date`,
    params
  );

  const { rows: dailyLeadRows } = await query(
    `WITH ${FILTERED_CAMPAIGNS_CTE}
     SELECT COALESCE(l.created_time, l.synced_at)::date::text date, COUNT(*) leads
     FROM meta_leads l
     JOIN filtered_campaigns fc ON fc.campaign_id = l.campaign_id
     WHERE COALESCE(l.created_time, l.synced_at)::date BETWEEN $4 AND $5
     GROUP BY 1`,
    params
  );

  // Zero-fill every day in range so the trend chart is continuous.
  const spendByDate = new Map(dailySpendRows.map((r) => [r.date, r]));
  const leadsByDate = new Map(dailyLeadRows.map((r) => [r.date, Number(r.leads)]));
  const timeseries = [];
  for (let d = new Date(`${since}T00:00:00Z`); d <= new Date(`${until}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    const r = spendByDate.get(date);
    timeseries.push({
      date,
      spend: Number(r?.spend || 0),
      impressions: Number(r?.impressions || 0),
      reach: Number(r?.reach || 0),
      clicks: Number(r?.clicks || 0),
      leads: leadsByDate.get(date) || 0,
    });
  }

  const campaigns = campaignRows.map((c) => {
    const spend = Number(c.spend);
    const impressions = Number(c.impressions);
    const reach = Number(c.reach);
    const clicks = Number(c.clicks);
    const leads = Number(c.leads);
    const conversions = Number(c.conversions);
    return {
      id: c.id,
      campaignId: c.campaign_id,
      name: c.name,
      status: c.status,
      objective: c.objective,
      spend,
      impressions,
      reach,
      clicks,
      leads,
      conversions,
      ...deriveMetrics({ spend, impressions, clicks, leads, conversions }),
    };
  });

  const totalsRaw = campaigns.reduce(
    (acc, c) => ({
      spend: acc.spend + c.spend,
      impressions: acc.impressions + c.impressions,
      reach: acc.reach + c.reach,
      clicks: acc.clicks + c.clicks,
      leads: acc.leads + c.leads,
      conversions: acc.conversions + c.conversions,
    }),
    { spend: 0, impressions: 0, reach: 0, clicks: 0, leads: 0, conversions: 0 }
  );

  return {
    range: { since, until },
    totals: { ...totalsRaw, ...deriveMetrics(totalsRaw) },
    timeseries,
    campaigns,
  };
}

// GET /crm/meta/campaigns/analytics
export const getCampaignAnalytics = asyncHandler(async (req, res) => {
  const parsedQuery = analyticsQuerySchema.parse(req.query);
  const { since, until } = resolveAnalyticsRange(parsedQuery);
  const result = await fetchCampaignAnalytics({ ...parsedQuery, since, until });
  res.json(result);
});
