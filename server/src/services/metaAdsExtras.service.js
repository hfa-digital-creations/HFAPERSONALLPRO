import crypto from 'node:crypto';
import { query } from '../config/db.js';
import { graph, getAdAccountContext } from './metaManage.service.js';

/**
 * Meta Ads Manager features beyond create/pause/budget: account billing &
 * spending limit, duplicate campaign, live ad sets/ads/results, and custom +
 * lookalike audiences built from the CRM. (Adding funds / payment methods
 * is not possible through Meta's API — only on Meta's own billing pages,
 * which billingUrl opens.)
 */

// ---------- Account & billing ----------

const ACCOUNT_STATUS = {
  1: 'Active',
  2: 'Disabled',
  3: 'Unsettled (payment due)',
  7: 'Pending risk review',
  8: 'Pending settlement',
  9: 'In grace period',
  100: 'Pending closure',
  101: 'Closed',
};

/** Money fields come back from Meta in the currency's minor unit (paise). */
export async function getAccountBilling(adAccountRef) {
  const { token, actId } = await getAdAccountContext(adAccountRef);
  const a = await graph(`/${actId}`, {
    token,
    params: { fields: 'name,currency,account_status,disable_reason,amount_spent,balance,spend_cap,funding_source_details,is_prepay_account,timezone_name' },
  });
  const numericId = actId.replace(/^act_/, '');
  return {
    name: a.name,
    currency: a.currency,
    status: ACCOUNT_STATUS[a.account_status] || `Status ${a.account_status}`,
    healthy: a.account_status === 1,
    amountSpent: Number(a.amount_spent || 0) / 100,
    balance: Number(a.balance || 0) / 100,
    spendCap: a.spend_cap && Number(a.spend_cap) > 0 ? Number(a.spend_cap) / 100 : null,
    prepaid: !!a.is_prepay_account,
    fundingSource: a.funding_source_details?.display_string || null,
    billingUrl: `https://business.facebook.com/billing_hub/payment_settings/?asset_id=${numericId}`,
    adsManagerUrl: `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${numericId}`,
  };
}

/** Account spending limit in rupees; 0 removes the limit. */
export async function setSpendCap(adAccountRef, rupees) {
  const { token, actId } = await getAdAccountContext(adAccountRef);
  await graph(`/${actId}`, { method: 'POST', token, params: { spend_cap: Math.round(Number(rupees) * 100) } });
  return getAccountBilling(adAccountRef);
}

// ---------- Campaign tools ----------

export async function duplicateCampaign(adAccountRef, campaignId) {
  const { token, account } = await getAdAccountContext(adAccountRef);
  const copy = await graph(`/${campaignId}/copies`, {
    method: 'POST',
    token,
    params: { deep_copy: true, status_option: 'PAUSED', rename_options: { rename_suffix: ' — copy' } },
  });
  const { syncCampaignsForAdAccount } = await import('../controllers/metaCampaigns.controller.js');
  await syncCampaignsForAdAccount(account).catch(() => {});
  return { campaignId: copy.copied_campaign_id };
}

/** Live ad sets, ads and last-7-days results for one campaign. */
export async function getCampaignDetail(adAccountRef, campaignId) {
  const { token } = await getAdAccountContext(adAccountRef);
  const [adSets, ads, insights] = await Promise.all([
    graph(`/${campaignId}/adsets`, { token, params: { fields: 'id,name,status,effective_status,daily_budget,lifetime_budget,optimization_goal', limit: 50 } }),
    graph(`/${campaignId}/ads`, { token, params: { fields: 'id,name,status,effective_status,adset_id,creative{thumbnail_url,body,title}', limit: 100 } }),
    graph(`/${campaignId}/insights`, { token, params: { date_preset: 'last_7d', fields: 'spend,impressions,reach,clicks,ctr,cpc,cpm,actions' } }).catch(() => ({ data: [] })),
  ]);
  const i = insights.data?.[0] || {};
  const action = (type) => Number((i.actions || []).find((x) => x.action_type === type)?.value || 0);
  return {
    adSets: adSets.data || [],
    ads: (ads.data || []).map((ad) => ({
      id: ad.id,
      name: ad.name,
      status: ad.status,
      effectiveStatus: ad.effective_status,
      adSetId: ad.adset_id,
      thumbnail: ad.creative?.thumbnail_url || null,
      text: ad.creative?.body || null,
    })),
    last7: {
      spend: Number(i.spend || 0),
      impressions: Number(i.impressions || 0),
      reach: Number(i.reach || 0),
      clicks: Number(i.clicks || 0),
      ctr: Number(i.ctr || 0),
      cpc: Number(i.cpc || 0),
      leads: action('lead') + action('onsite_conversion.lead_grouped'),
      messages: action('onsite_conversion.messaging_conversation_started_7d'),
    },
  };
}

// ---------- Audiences ----------

const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
function normPhone(p) {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 10) d = `91${d}`; // Indian mobile without the country code
  return d.length >= 11 ? d : null;
}
const normEmail = (e) => (e && /@/.test(e) ? String(e).trim().toLowerCase() : null);

export async function listAudiences(adAccountRef) {
  const { token, actId } = await getAdAccountContext(adAccountRef);
  const data = await graph(`/${actId}/customaudiences`, {
    token,
    params: { fields: 'id,name,subtype,approximate_count_lower_bound,approximate_count_upper_bound,delivery_status,operation_status', limit: 100 },
  });
  return (data.data || []).map((a) => ({
    id: a.id,
    name: a.name,
    subtype: a.subtype,
    size:
      a.approximate_count_lower_bound > 0
        ? `${Number(a.approximate_count_lower_bound).toLocaleString('en-IN')}–${Number(a.approximate_count_upper_bound || a.approximate_count_lower_bound).toLocaleString('en-IN')}`
        : 'Too small / processing',
    status: a.operation_status?.description || a.delivery_status?.description || null,
  }));
}

/**
 * Custom audience from this organization's CRM clients. Phones and emails
 * are normalised and SHA-256 hashed before they leave the server, as Meta
 * requires — raw contact details are never sent.
 */
export async function createAudienceFromCrm(adAccountRef, { name, organizationId, statuses }) {
  const { token, actId } = await getAdAccountContext(adAccountRef);
  const params = [organizationId];
  let where = 'organization_id = $1 AND deleted_at IS NULL';
  if (statuses?.length) {
    params.push(statuses);
    where += ' AND status = ANY($2)';
  }
  const { rows } = await query(`SELECT phone, email FROM clients WHERE ${where}`, params);
  const data = rows
    .map((r) => [normPhone(r.phone), normEmail(r.email)])
    .filter(([p, e]) => p || e)
    .map(([p, e]) => [p ? sha(p) : '', e ? sha(e) : '']);
  if (!data.length) throw new Error('No clients with a phone number or email to build an audience from.');

  const aud = await graph(`/${actId}/customaudiences`, {
    method: 'POST',
    token,
    params: { name, subtype: 'CUSTOM', description: 'Created from HFA OS CRM', customer_file_source: 'USER_PROVIDED_ONLY' },
  });
  for (let i = 0; i < data.length; i += 5000) {
    await graph(`/${aud.id}/users`, { method: 'POST', token, params: { payload: { schema: ['PHONE', 'EMAIL'], data: data.slice(i, i + 5000) } } });
  }
  return { id: aud.id, uploaded: data.length };
}

export async function createLookalike(adAccountRef, { originAudienceId, ratio = 0.01, name }) {
  const { token, actId } = await getAdAccountContext(adAccountRef);
  const r = Math.min(0.1, Math.max(0.01, Number(ratio) || 0.01));
  const aud = await graph(`/${actId}/customaudiences`, {
    method: 'POST',
    token,
    params: {
      name: name || `Lookalike ${Math.round(r * 100)}% — India`,
      subtype: 'LOOKALIKE',
      origin_audience_id: originAudienceId,
      lookalike_spec: { type: 'similarity', ratio: r, country: 'IN' },
    },
  });
  return { id: aud.id };
}
