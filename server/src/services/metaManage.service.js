import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { decrypt } from './encryption.service.js';
import { MetaApiError } from './meta.service.js';

/**
 * Meta Ads Campaign Manager: create and manage real campaigns through the
 * Marketing API (needs the ads_management permission — reconnect Meta
 * after upgrading). Every object is created PAUSED; nothing spends money
 * until a person explicitly activates it.
 */

const GRAPH = () => `https://graph.facebook.com/${env.meta.graphApiVersion}`;

export async function graph(path, { method = 'GET', params = {}, token }) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null) continue;
    body.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  body.set('access_token', token);
  const url = method === 'GET' ? `${GRAPH()}${path}${path.includes('?') ? '&' : '?'}${body}` : `${GRAPH()}${path}`;
  // A dropped connection ("fetch failed") is retried once for reads; writes are
  // never retried (they might have reached Meta). Either way the user gets a
  // clear message instead of "Internal server error".
  let res;
  for (let attempt = 1; ; attempt++) {
    try {
      res = await fetch(url, {
        method,
        ...(method === 'GET' ? {} : { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body }),
        signal: AbortSignal.timeout(30000),
      });
      break;
    } catch (err) {
      if (method === 'GET' && attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new MetaApiError(`could not reach Meta (${err.name === 'TimeoutError' ? 'timed out' : 'internet connection problem'}) — please try again.`, {});
    }
  }
  const data = await res.json();
  if (!res.ok || data.error) {
    const e = data.error || {};
    const hint =
      e.code === 200 || e.code === 10 || /permission|ads_management/i.test(e.message || '')
        ? ' — reconnect Meta in CRM → Meta Ads so the app gets permission to manage ads (ads_management).'
        : '';
    throw new MetaApiError(`${e.error_user_msg || e.message || `Graph API ${res.status}`}${hint}`, e);
  }
  return data;
}

/** The connected user token + account row for an ad account (our row id or act_ id). */
export async function getAdAccountContext(adAccountRef) {
  const { rows } = await query(
    `SELECT a.*, t.encrypted_token FROM meta_ad_accounts a
     JOIN LATERAL (SELECT encrypted_token FROM meta_tokens WHERE meta_account_id = a.meta_account_id AND token_type = 'user' ORDER BY created_at DESC LIMIT 1) t ON true
     WHERE a.id::text = $1 OR a.ad_account_id = $1 LIMIT 1`,
    [String(adAccountRef)]
  );
  const acc = rows[0];
  if (!acc) throw new Error('Ad account not found — connect Meta first.');
  return { account: acc, token: decrypt(acc.encrypted_token), actId: acc.ad_account_id.startsWith('act_') ? acc.ad_account_id : `act_${acc.ad_account_id}` };
}

export async function getPermissions(adAccountRef) {
  const { token } = await getAdAccountContext(adAccountRef);
  const data = await graph('/me/permissions', { token });
  const granted = (data.data || []).filter((p) => p.status === 'granted').map((p) => p.permission);
  return { canManage: granted.includes('ads_management'), granted };
}

// ---------- Targeting search ----------

export async function searchInterests(adAccountRef, q) {
  const { token } = await getAdAccountContext(adAccountRef);
  const data = await graph('/search', { token, params: { type: 'adinterest', q, limit: 15, locale: 'en_US' } });
  return (data.data || []).map((i) => ({ id: i.id, name: i.name, audienceSize: i.audience_size_upper_bound || i.audience_size || null, path: (i.path || []).join(' › ') }));
}

export async function searchLocations(adAccountRef, q) {
  const { token } = await getAdAccountContext(adAccountRef);
  const data = await graph('/search', { token, params: { type: 'adgeolocation', q, location_types: ['city', 'region'], country_code: 'IN', limit: 10 } });
  return (data.data || []).map((l) => ({ key: l.key, name: l.name, type: l.type, region: l.region, country: l.country_code }));
}

export async function listPages() {
  const { rows } = await query('SELECT page_id, name, instagram_business_account_id FROM meta_pages ORDER BY name');
  return rows;
}

export async function listLeadForms(pageId) {
  const { rows } = await query(
    `SELECT encrypted_token FROM meta_tokens WHERE token_type = 'page' AND page_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [pageId]
  );
  if (!rows[0]) return [];
  const data = await graph(`/${pageId}/leadgen_forms`, { token: decrypt(rows[0].encrypted_token), params: { fields: 'id,name,status', limit: 50 } });
  return (data.data || []).filter((f) => f.status === 'ACTIVE').map((f) => ({ id: f.id, name: f.name }));
}

// ---------- Create ----------

export const OBJECTIVES = {
  leads: { label: 'Leads (instant form)', objective: 'OUTCOME_LEADS', optimization: 'LEAD_GENERATION', destination: 'ON_AD', cta: 'SIGN_UP' },
  whatsapp: { label: 'Messages on WhatsApp', objective: 'OUTCOME_ENGAGEMENT', optimization: 'CONVERSATIONS', destination: 'WHATSAPP', cta: 'WHATSAPP_MESSAGE' },
  traffic: { label: 'Website traffic', objective: 'OUTCOME_TRAFFIC', optimization: 'LINK_CLICKS', destination: 'WEBSITE', cta: 'LEARN_MORE' },
  awareness: { label: 'Awareness (reach)', objective: 'OUTCOME_AWARENESS', optimization: 'REACH', destination: null, cta: 'LEARN_MORE' },
};
export const CTA_TYPES = ['LEARN_MORE', 'SIGN_UP', 'CONTACT_US', 'SHOP_NOW', 'BOOK_TRAVEL', 'GET_QUOTE', 'APPLY_NOW', 'WHATSAPP_MESSAGE', 'CALL_NOW'];

function buildTargeting(a) {
  const t = { age_min: Math.max(18, Number(a.ageMin) || 18), age_max: Math.min(65, Number(a.ageMax) || 65) };
  if (a.genders && a.genders !== 'all') t.genders = [a.genders === 'men' ? 1 : 2];
  if (a.cities?.length) {
    t.geo_locations = { cities: a.cities.map((c) => ({ key: c.key, radius: Math.min(80, Math.max(1, Number(a.radiusKm) || 15)), distance_unit: 'kilometer' })) };
  } else if (a.regions?.length) {
    t.geo_locations = { regions: a.regions.map((r) => ({ key: r.key })) };
  } else {
    t.geo_locations = { countries: ['IN'] };
  }
  if (a.interests?.length) t.flexible_spec = [{ interests: a.interests.map((i) => ({ id: i.id, name: i.name })) }];
  if (a.customAudiences?.length) t.custom_audiences = a.customAudiences.map((c) => ({ id: c.id }));
  if (a.excludedAudiences?.length) t.excluded_custom_audiences = a.excludedAudiences.map((c) => ({ id: c.id }));
  t.targeting_automation = { advantage_audience: a.advantageAudience ? 1 : 0 };
  return t;
}

/**
 * Campaign -> ad set -> (image) -> creative -> ad, all PAUSED. If any step
 * fails, already-created objects are deleted so nothing half-built is left
 * in the ad account.
 */
export async function createFullCampaign(input) {
  const { token, actId, account } = await getAdAccountContext(input.adAccountId);
  const preset = OBJECTIVES[input.objective];
  if (!preset) throw new Error('Unknown objective');
  const created = [];
  const minor = (rupees) => Math.round(Number(rupees) * 100); // Meta budgets are in the currency's minor unit

  try {
    const campaign = await graph(`/${actId}/campaigns`, {
      method: 'POST',
      token,
      params: {
        name: input.name,
        objective: preset.objective,
        status: 'PAUSED',
        special_ad_categories: input.specialAdCategory && input.specialAdCategory !== 'NONE' ? [input.specialAdCategory] : [],
        buying_type: 'AUCTION',
        is_adset_budget_sharing_enabled: false,
      },
    });
    created.push(campaign.id);

    const promoted = preset.objective === 'OUTCOME_LEADS' || preset.destination === 'WHATSAPP' ? { page_id: input.pageId } : undefined;
    const adSet = await graph(`/${actId}/adsets`, {
      method: 'POST',
      token,
      params: {
        name: `${input.name} — audience`,
        campaign_id: campaign.id,
        status: 'PAUSED',
        billing_event: 'IMPRESSIONS',
        optimization_goal: preset.optimization,
        bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
        ...(input.budgetType === 'lifetime' ? { lifetime_budget: minor(input.budget) } : { daily_budget: minor(input.budget) }),
        start_time: input.startTime || undefined,
        end_time: input.endTime || undefined,
        destination_type: preset.destination || undefined,
        promoted_object: promoted,
        targeting: buildTargeting(input.audience || {}),
      },
    });
    created.push(adSet.id);

    const link = preset.destination === 'WHATSAPP' ? 'https://api.whatsapp.com/send' : input.link || `https://facebook.com/${input.pageId}`;
    const cta =
      preset.objective === 'OUTCOME_LEADS'
        ? { type: input.cta || 'SIGN_UP', value: { lead_gen_form_id: input.leadFormId } }
        : preset.destination === 'WHATSAPP'
          ? { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } }
          : { type: input.cta || preset.cta, value: { link } };

    // First ad + any extra A/B variants — each with its own copy and an
    // image or a video.
    const variants = [
      { primaryText: input.primaryText, headline: input.headline, description: input.description, image: input.image, video: input.video },
      ...(input.extraAds || []),
    ];
    const adIds = [];
    let firstCreativeId = null;
    for (const [i, v] of variants.entries()) {
      let imageHash = null;
      if (v.image?.base64) {
        const img = await graph(`/${actId}/adimages`, { method: 'POST', token, params: { bytes: v.image.base64 } });
        imageHash = Object.values(img.images || {})[0]?.hash || null;
      }
      let storySpec;
      if (v.video?.buffer) {
        const { videoId, thumbnailUrl } = await uploadAdVideo(actId, token, v.video);
        storySpec = {
          video_data: {
            video_id: videoId,
            message: v.primaryText,
            title: v.headline || undefined,
            link_description: v.description || undefined,
            // Meta requires a thumbnail: the variant's poster if it has one, else Meta's own frame.
            ...(imageHash ? { image_hash: imageHash } : { image_url: thumbnailUrl }),
            call_to_action: cta,
          },
        };
      } else {
        storySpec = {
          link_data: {
            message: v.primaryText,
            name: v.headline || undefined,
            description: v.description || undefined,
            link,
            ...(imageHash ? { image_hash: imageHash } : {}),
            call_to_action: cta,
          },
        };
      }
      const cr = await graph(`/${actId}/adcreatives`, {
        method: 'POST',
        token,
        params: {
          name: `${input.name} — creative${i ? ` ${i + 1}` : ''}`,
          object_story_spec: {
            page_id: input.pageId,
            ...(input.instagramActorId ? { instagram_user_id: input.instagramActorId } : {}),
            ...storySpec,
          },
        },
      });
      created.push(cr.id);
      firstCreativeId = firstCreativeId || cr.id;
      const adRow = await graph(`/${actId}/ads`, {
        method: 'POST',
        token,
        params: { name: `${input.name} — ad${i ? ` ${i + 1}` : ''}`, adset_id: adSet.id, creative: { creative_id: cr.id }, status: 'PAUSED' },
      });
      created.push(adRow.id);
      adIds.push(adRow.id);
    }
    const creative = { id: firstCreativeId };
    const ad = { id: adIds[0] };

    // Everything was built paused; switch it on only once the whole set succeeded.
    let status = 'PAUSED';
    if (input.activate) {
      for (const id of [campaign.id, adSet.id, ...adIds]) await graph(`/${id}`, { method: 'POST', token, params: { status: 'ACTIVE' } });
      status = 'ACTIVE';
    }

    // Refresh the local copy so it shows up in the campaign list straight away.
    const { syncCampaignsForAdAccount } = await import('../controllers/metaCampaigns.controller.js');
    await syncCampaignsForAdAccount(account).catch((err) => console.warn('[meta-manage] sync after create failed:', err.message));

    return { campaignId: campaign.id, adSetId: adSet.id, creativeId: creative.id, adId: ad.id, adIds, status };
  } catch (err) {
    for (const id of created.reverse()) {
      await graph(`/${id}`, { method: 'DELETE', token }).catch(() => {});
    }
    throw err;
  }
}


/**
 * Uploads an ad video to the ad account and waits until Meta has processed
 * it (a video creative can't be made before that). Returns its id and a
 * thumbnail Meta generated.
 */
export async function uploadAdVideo(actId, token, video) {
  const form = new FormData();
  form.set('access_token', token);
  form.set('name', video.name || 'ad-video.mp4');
  form.set('source', new Blob([video.buffer], { type: video.mime || 'video/mp4' }), video.name || 'ad-video.mp4');
  const res = await fetch(`${GRAPH()}/${actId}/advideos`, { method: 'POST', body: form, signal: AbortSignal.timeout(10 * 60 * 1000) });
  const data = await res.json();
  if (!res.ok || data.error) throw new MetaApiError(`Video upload failed: ${data.error?.error_user_msg || data.error?.message || res.status}`, data.error);
  const videoId = data.id;
  const deadline = Date.now() + 8 * 60 * 1000;
  for (;;) {
    const st = await graph(`/${videoId}`, { token, params: { fields: 'status' } });
    const vs = st.status?.video_status;
    if (vs === 'ready') break;
    if (vs === 'error') throw new MetaApiError('Meta could not process the video — try an MP4 (H.264), under 4 GB.', st.status);
    if (Date.now() > deadline) throw new MetaApiError('Meta is still processing the video — try publishing again in a few minutes.');
    await new Promise((r) => setTimeout(r, 5000));
  }
  const thumbs = await graph(`/${videoId}/thumbnails`, { token, params: { fields: 'uri,is_preferred' } });
  const thumb = (thumbs.data || []).find((t) => t.is_preferred) || thumbs.data?.[0];
  return { videoId, thumbnailUrl: thumb?.uri };
}

// ---------- Manage ----------

export async function setStatus(adAccountRef, objectId, status) {
  if (!['ACTIVE', 'PAUSED', 'ARCHIVED'].includes(status)) throw new Error('Invalid status');
  const { token, account } = await getAdAccountContext(adAccountRef);
  await graph(`/${objectId}`, { method: 'POST', token, params: { status } });
  await query('UPDATE meta_campaigns SET status = $2 WHERE campaign_id = $1', [objectId, status]).catch(() => {});
  await query('UPDATE meta_ad_sets SET status = $2 WHERE ad_set_id = $1', [objectId, status]).catch(() => {});
  return { ok: true, account: account.ad_account_id };
}

export async function setBudget(adAccountRef, objectId, { daily, lifetime }) {
  const { token } = await getAdAccountContext(adAccountRef);
  const params = daily != null ? { daily_budget: Math.round(Number(daily) * 100) } : { lifetime_budget: Math.round(Number(lifetime) * 100) };
  await graph(`/${objectId}`, { method: 'POST', token, params });
  if (params.daily_budget) {
    await query('UPDATE meta_ad_sets SET daily_budget = $2 WHERE ad_set_id = $1', [objectId, params.daily_budget]).catch(() => {});
    await query('UPDATE meta_campaigns SET daily_budget = $2 WHERE campaign_id = $1', [objectId, params.daily_budget]).catch(() => {});
  }
  return { ok: true };
}

export async function listManagedCampaigns(adAccountRef) {
  const { account } = await getAdAccountContext(adAccountRef);
  const { rows } = await query(
    `SELECT c.campaign_id, c.name, c.status, c.objective, c.daily_budget, c.lifetime_budget, c.created_time,
            COALESCE(json_agg(json_build_object('ad_set_id', s.ad_set_id, 'name', s.name, 'status', s.status, 'daily_budget', s.daily_budget, 'lifetime_budget', s.lifetime_budget))
              FILTER (WHERE s.id IS NOT NULL), '[]') AS ad_sets,
            (SELECT json_build_object('spend', COALESCE(SUM(i.spend), 0), 'clicks', COALESCE(SUM(i.clicks), 0), 'impressions', COALESCE(SUM(i.impressions), 0), 'reach', COALESCE(SUM(i.reach), 0))
               FROM meta_campaign_insights i WHERE i.campaign_id = c.id AND i.date >= current_date - 30) AS last30
     FROM meta_campaigns c
     LEFT JOIN meta_ad_sets s ON s.campaign_id = c.id
     WHERE c.ad_account_id = $1
     GROUP BY c.id ORDER BY c.created_time DESC NULLS LAST`,
    [account.id]
  );
  return rows;
}

// ---------- AI builder ----------

export async function draftCampaignWithAi(description) {
  const { getAiProvider } = await import('../ai-engine/index.js');
  const { content } = await getAiProvider().chat({
    messages: [
      {
        role: 'user',
        content: `You are a senior Meta Ads strategist for Indian SMBs. Turn this request (Tamil/Tanglish/English) into a Meta campaign draft.
Objectives: leads (instant form), whatsapp (click-to-WhatsApp messages), traffic (website), awareness.
Return ONLY JSON:
{"name": "...", "objective": "leads|whatsapp|traffic|awareness", "budget": <daily rupees, number>, "durationDays": <number or null>,
 "audience": {"cities": ["city names in India"], "radiusKm": 15, "ageMin": 18, "ageMax": 65, "genders": "all|men|women", "interestKeywords": ["3-6 Meta interest keywords in English"]},
 "primaryText": "≤125 chars, in the language the user wants (default Tamil+English mix)", "headline": "≤40 chars", "description": "≤30 chars", "cta": "LEARN_MORE|SIGN_UP|CONTACT_US|SHOP_NOW|GET_QUOTE|BOOK_TRAVEL|APPLY_NOW|CALL_NOW",
 "rationale": "2-3 sentences: why this objective, audience and budget"}
Budget: if not given, suggest a sensible starting daily budget for a small Indian business (₹300-1000/day). Never invent offers or prices the user didn't mention.

REQUEST: ${description}`,
      },
    ],
  });
  const m = (content || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('AI could not draft that campaign.');
  return JSON.parse(m[0]);
}
