import { query } from '../config/db.js';
import { uploadBuffer, getObjectBuffer } from './storage.service.js';
import { renderPoster } from './posterRenderer.service.js';
import { getAdAccountContext, searchLocations, searchInterests, listPages, listLeadForms, createFullCampaign, getPermissions, OBJECTIVES } from './metaManage.service.js';
import { getAccountBilling } from './metaAdsExtras.service.js';

/**
 * AI Campaign Agent for Meta ads.
 *
 *   brief ─▶ analyse: best strategy + the questions it needs answered
 *         ─▶ answers (+ photos, optional) ─▶ plan: objective, audience,
 *            budget, 2–3 ad variants, posters generated where no photo
 *         ─▶ publish (one confirmation, because it spends money)
 *         ─▶ report of everything it did.
 *
 * Long steps run in the background; the page polls the draft's status.
 */

// ---------- helpers ----------

async function ai(prompt) {
  const { getAiProvider } = await import('../ai-engine/index.js');
  const { content } = await getAiProvider().chat({ messages: [{ role: 'user', content: prompt }] });
  const m = (content || '').match(/\{[\s\S]*\}/);
  if (!m) throw new Error('The AI did not return a usable answer — please try again.');
  return JSON.parse(m[0]);
}

async function update(id, fields) {
  const keys = Object.keys(fields);
  const values = keys.map((k) => (fields[k] !== null && typeof fields[k] === 'object' ? JSON.stringify(fields[k]) : fields[k]));
  await query(`UPDATE meta_campaign_drafts SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [id, ...values]);
}

export async function getDraft(id, organizationId) {
  const { rows } = await query('SELECT * FROM meta_campaign_drafts WHERE id = $1 AND organization_id = $2', [id, organizationId]);
  return rows[0] || null;
}

export async function listDrafts(organizationId, adAccountId) {
  const { rows } = await query(
    `SELECT id, brief, status, progress, created_at, plan->>'name' AS name, result->>'status' AS meta_status
     FROM meta_campaign_drafts WHERE organization_id = $1 AND ($2::text IS NULL OR ad_account_id = $2)
     ORDER BY created_at DESC LIMIT 50`,
    [organizationId, adAccountId || null]
  );
  return rows;
}

/** What the business sells, with real prices — so the agent never invents an offer. */
async function businessContext(organizationId) {
  const { WHATSAPP_SYSTEM_PROMPT: p } = await import('../ai-engine/whatsappOrchestrator.js');
  const slice = (from, to) => {
    const a = p.indexOf(from);
    const b = p.indexOf(to, a + 1);
    return a >= 0 ? p.slice(a, b > a ? b : undefined) : '';
  };
  const { rows } = await query(
    `SELECT o.name, s.pitch_notes FROM organizations o LEFT JOIN sales_caller_settings s ON s.organization_id = o.id WHERE o.id = $1`,
    [organizationId]
  );
  const org = rows[0] || {};
  return `BUSINESS: ${org.name || 'HFA Digital Creations'} — a digital agency in Salem, Tamil Nadu, India.
${slice('SERVICES —', 'COLLECTING LEAD DETAILS')}
${slice('REEL / SOCIAL MEDIA HANDLING PLANS', 'PRICE NEGOTIATION')}
${org.pitch_notes ? `APPROVED PITCH NOTES / OFFERS:\n${org.pitch_notes}` : ''}`.slice(0, 9000);
}

// ---------- 1. brief -> strategy + questions ----------

export async function startDraft({ organizationId, userId, adAccountId, brief }) {
  const { rows } = await query(
    `INSERT INTO meta_campaign_drafts (organization_id, created_by, ad_account_id, brief, progress) VALUES ($1, $2, $3, $4, 'Understanding what you want…') RETURNING *`,
    [organizationId, userId, adAccountId, brief]
  );
  const draft = rows[0];
  analyse(draft).catch(async (err) => {
    console.error('[campaign-agent] analyse failed:', err.message);
    await update(draft.id, { status: 'failed', error: err.message, progress: null });
  });
  return draft;
}

async function analyse(draft) {
  const [context, pages] = await Promise.all([businessContext(draft.organization_id), listPages()]);
  const out = await ai(`You are a senior Meta Ads strategist for small businesses in Tamil Nadu, India. The owner wants to run ads for their OWN business (described below) and asked:

"${draft.brief}"

${context}

Decide the best campaign approach and what you still need to know.
Objectives you can use: whatsapp (click-to-WhatsApp chats — usually best for Indian service businesses), leads (instant form), traffic (website visits), awareness (reach).
Return ONLY JSON:
{"summary": "one line: what campaign this is",
 "recommendedObjective": "whatsapp|leads|traffic|awareness",
 "why": "2-3 sentences: why this objective + approach will work best for this ask",
 "strategy": ["4-6 short bullets: the angle, the audience, the offer framing, the creative approach, how success will be measured"],
 "recommended": {"dailyBudget": <rupees>, "durationDays": <7|14|30>, "cities": ["city"], "ageMin": <n>, "ageMax": <n>, "gender": "all|women|men", "language": "Tamil + English|Tamil|English"},
 "extraQuestions": [{"id": "q1", "question": "...", "type": "single|multi|text", "options": ["…"], "recommended": "…"}]}
extraQuestions: 2-4 questions specific to THIS campaign that change the ads (e.g. which package/plan to promote and its price from the list above, the offer or hook, who the ideal customer is, a USP to highlight). Use the real prices above as options; never invent discounts.`);

  const rec = out.recommended || {};
  const objectiveOptions = Object.entries(OBJECTIVES).map(([k, o]) => ({ value: k, label: o.label }));
  const questions = [
    { id: 'objective', question: 'How should interested people reach you?', type: 'single', options: objectiveOptions, recommended: out.recommendedObjective in OBJECTIVES ? out.recommendedObjective : 'whatsapp' },
    ...(pages.length > 1
      ? [{ id: 'pageId', question: 'Which Facebook page should run the ads?', type: 'single', options: pages.map((p) => ({ value: p.page_id, label: p.name })), recommended: pages.find((p) => /hfa.*creation/i.test(p.name))?.page_id || pages[0].page_id }]
      : []),
    ...(Array.isArray(out.extraQuestions) ? out.extraQuestions : []).slice(0, 4).map((q, i) => ({
      id: q.id || `q${i + 1}`,
      question: String(q.question || ''),
      type: ['single', 'multi', 'text'].includes(q.type) ? q.type : 'text',
      options: Array.isArray(q.options) ? q.options.slice(0, 6).map((o) => ({ value: String(o), label: String(o) })) : [],
      recommended: q.recommended ? String(q.recommended) : undefined,
    })),
    { id: 'cities', question: 'Which cities / areas should see the ads?', type: 'text', recommended: (rec.cities || ['Salem']).join(', '), placeholder: 'e.g. Salem, Namakkal, Erode' },
    { id: 'audience', question: 'Who should see them?', type: 'text', recommended: `${rec.gender && rec.gender !== 'all' ? `${rec.gender}, ` : ''}age ${rec.ageMin || 24}-${rec.ageMax || 50}`, placeholder: 'e.g. business owners, age 25-50' },
    {
      id: 'dailyBudget',
      question: 'Daily budget (₹)?',
      type: 'single',
      allowCustom: true,
      options: [...new Set([300, 500, 1000, 2000, Math.round(Number(rec.dailyBudget) || 500)])]
        .sort((x, y) => x - y)
        .map((v) => ({ value: String(v), label: `₹${v.toLocaleString('en-IN')} / day` })),
      recommended: String(Math.round(Number(rec.dailyBudget) || 500)),
    },
    { id: 'durationDays', question: 'How long should it run?', type: 'single', options: [{ value: '7', label: '7 days' }, { value: '14', label: '14 days' }, { value: '30', label: '30 days' }, { value: '0', label: 'Until I stop it' }], recommended: String(rec.durationDays || 14) },
    { id: 'language', question: 'Ad language?', type: 'single', options: ['Tamil + English', 'Tamil', 'English'].map((v) => ({ value: v, label: v })), recommended: rec.language || 'Tamil + English' },
    { id: 'creative', question: 'Images / videos for the ads?', type: 'single', options: [{ value: 'generate', label: 'Design posters for me' }, { value: 'upload', label: "I'll upload my own images or videos" }], recommended: 'generate' },
  ];

  await update(draft.id, {
    strategy: { summary: out.summary, recommendedObjective: out.recommendedObjective, why: out.why, points: out.strategy || [] },
    questions,
    status: 'questions',
    progress: null,
  });
}

// ---------- 2. answers (+ photos) -> plan with creatives ----------

export async function submitAnswers(draft, { answers, photos }) {
  await update(draft.id, { answers, status: 'planning', progress: 'Building the campaign…', error: null });
  // Photos are stored first so the background job can use them.
  const uploaded = [];
  for (const [i, f] of (photos || []).entries()) {
    const key = `meta-agent/${draft.id}/upload-${Date.now()}-${i}.${mediaExt(f.mimetype)}`;
    await uploadBuffer(key, f.buffer, f.mimetype);
    uploaded.push({ key, source: 'upload', mime: f.mimetype, kind: f.mimetype.startsWith('video/') ? 'video' : 'image', name: f.originalname });
  }
  // Re-planning ("Change answers") keeps media uploaded earlier unless new files were sent.
  if (!uploaded.length) {
    for (const c of draft.creatives || []) if (c.source === 'upload') uploaded.push({ key: c.key, source: 'upload', mime: c.mime, kind: c.kind || 'image', name: c.name });
  }
  buildPlan({ ...draft, answers }, uploaded).catch(async (err) => {
    console.error('[campaign-agent] plan failed:', err.message);
    await update(draft.id, { status: 'failed', error: err.message, progress: null });
  });
}

function parseAge(text) {
  const m = String(text || '').match(/(\d{2})\s*[-–to]+\s*(\d{2})/);
  return m ? [Math.max(18, Number(m[1])), Math.min(65, Number(m[2]))] : null;
}

async function buildPlan(draft, uploaded) {
  const a = draft.answers || {};
  const objective = OBJECTIVES[a.objective] ? a.objective : 'whatsapp';
  const context = await businessContext(draft.organization_id);
  const extraAnswers = (draft.questions || [])
    .filter((q) => !['objective', 'pageId', 'cities', 'audience', 'dailyBudget', 'durationDays', 'language', 'creative'].includes(q.id))
    .map((q) => `- ${q.question} → ${a[q.id] || q.recommended || '(no answer)'}`)
    .join('\n');

  await update(draft.id, { progress: 'Writing the ads…' });
  const out = await ai(`Create a ready-to-publish Meta ad campaign.
REQUEST: "${draft.brief}"
STRATEGY: ${JSON.stringify(draft.strategy)}
OBJECTIVE: ${objective} (${OBJECTIVES[objective].label})
AUDIENCE: cities ${a.cities || 'Salem'}; ${a.audience || ''}
LANGUAGE: ${a.language || 'Tamil + English'}. ${
    (a.language || 'Tamil + English') === 'English'
      ? 'Write everything in clear Indian English.'
      : (a.language || '').startsWith('Tamil +')
        ? 'This is REQUIRED: write each ad primaryText MAINLY in colloquial Tamil (Tamil script), keeping only common English business words (reels, shoot, social media, package, WhatsApp) in English — the way Salem business owners actually talk. Poster headline may be short English or Tamil; the poster subline MUST be in Tamil script.'
        : 'This is REQUIRED: write the primaryText, poster headline and subline in natural colloquial Tamil (Tamil script).'
  }
CALL TO ACTION: ${
    objective === 'whatsapp' ? 'people tap to chat on WhatsApp — the poster button text must invite a WhatsApp chat (e.g. "WhatsApp us", "Chat on WhatsApp", "WhatsApp-ல பேசுங்க").' : objective === 'leads' ? 'people fill a short form — button like "Get a quote" / "Book a call".' : 'match the button to the action.'
  }
OWNER'S ANSWERS:
${extraAnswers || '- none'}
${context}

Rules: use only real services/prices above; no fake discounts, fake urgency, fake reviews or guaranteed results (Meta rejects those, and they're dishonest). Primary text ≤ 300 chars, headline ≤ 40, description ≤ 30.
Return ONLY JSON:
{"name": "short campaign name",
 "ageMin": <18-65>, "ageMax": <18-65>, "gender": "all|women|men",
 "interestKeywords": ["4-6 Meta interest keywords in English, e.g. Small business, Entrepreneurship, Instagram"],
 "ads": [ {"angle": "what this variant tests", "primaryText": "...", "headline": "...", "description": "...", "cta": "LEARN_MORE|CONTACT_US|SIGN_UP|GET_QUOTE",
           "poster": {"layout": "bold|split|offer", "badge": "short tag or price, optional", "headline": "≤ 45 chars", "subline": "≤ 90 chars", "bullets": ["≤ 3 short benefits"], "cta": "button text ≤ 18 chars"}} ],
 "notes": ["anything the owner should know"]}
Make 3 ad variants, each testing a different angle (e.g. pain point, offer/value, proof/process). Use a different poster layout for each.`);

  // Resolve targeting to real Meta ids (works with read access).
  await update(draft.id, { progress: 'Finding the audience on Meta…' });
  const cities = [];
  for (const name of String(a.cities || 'Salem').split(/[,،]+/).map((s) => s.trim()).filter(Boolean).slice(0, 8)) {
    const hit = (await searchLocations(draft.ad_account_id, name).catch(() => []))[0];
    if (hit) cities.push({ key: hit.key, name: `${hit.name}${hit.region ? `, ${hit.region}` : ''}` });
  }
  const interests = [];
  for (const k of (out.interestKeywords || []).slice(0, 6)) {
    const hit = (await searchInterests(draft.ad_account_id, k).catch(() => []))[0];
    if (hit && !interests.some((i) => i.id === hit.id)) interests.push({ id: hit.id, name: hit.name });
  }
  const age = parseAge(a.audience) || [out.ageMin || 24, out.ageMax || 50];
  const gender = /women|female|பெண்/i.test(a.audience || '') ? 'women' : /\bmen\b|male|ஆண்/i.test(a.audience || '') ? 'men' : out.gender || 'all';

  // Page, lead form, billing checks.
  const pages = await listPages();
  const pageId = a.pageId || pages.find((p) => /hfa.*creation/i.test(p.name))?.page_id || pages[0]?.page_id;
  const page = pages.find((p) => p.page_id === pageId);
  const warnings = [...(out.notes || [])].map(String);
  let finalObjective = objective;
  let leadFormId = null;
  if (objective === 'leads') {
    const forms = await listLeadForms(pageId).catch(() => []);
    if (forms[0]) leadFormId = forms[0].id;
    else {
      finalObjective = 'whatsapp';
      warnings.push(`No active instant form on "${page?.name}", so the campaign uses WhatsApp chats instead. Create an instant form in Meta to use Leads.`);
    }
  }
  if (finalObjective === 'whatsapp') warnings.push(`WhatsApp ads need "${page?.name}" to be linked to your WhatsApp Business number in Meta.`);
  try {
    const b = await getAccountBilling(draft.ad_account_id);
    if (b.prepaid && b.balance <= 0 && /0\.00/.test(b.fundingSource || '')) warnings.push('The ad account has no prepaid funds — the ads will not deliver until you add funds.');
    if (b.spendCap != null && b.amountSpent >= b.spendCap - 1) warnings.push('The account spending limit has been reached — raise or remove it, or the ads will not deliver.');
  } catch {
    /* billing read is best-effort */
  }

  // Creatives: uploaded photos first, posters for the rest (or all, if asked).
  await update(draft.id, { progress: 'Designing the posters…' });
  const { rows: orgRows } = await query('SELECT name, brand_color, logo_object_key FROM organizations WHERE id = $1', [draft.organization_id]);
  const org = orgRows[0] || {};
  let logoDataUrl = null;
  if (org.logo_object_key) {
    const buf = await getObjectBuffer(org.logo_object_key).catch(() => null);
    if (buf) logoDataUrl = `data:image/png;base64,${buf.toString('base64')}`;
  }
  const ads = (Array.isArray(out.ads) ? out.ads : []).slice(0, 3);
  if (!ads.length) throw new Error('The AI did not produce any ads — please try again.');
  const creatives = [];
  for (const [i, ad] of ads.entries()) {
    // Your own files are used for the first ads (whatever the answer said);
    // with "upload" chosen and fewer files than ads, they're reused.
    const own = uploaded[i] || (a.creative === 'upload' ? uploaded[i % Math.max(1, uploaded.length)] : null);
    if (own && own.kind !== 'video') {
      creatives.push({ ...own, variant: i });
      continue;
    }
    const png = await renderPoster(
      { ...ad.poster, footerRight: ad.poster?.footer || '', layout: ad.poster?.layout || ['bold', 'split', 'offer'][i % 3] },
      { brandName: org.name, brandColor: org.brand_color || '#8206bc', logoDataUrl }
    );
    const key = `meta-agent/${draft.id}/poster-${i}-${Date.now()}.png`;
    await uploadBuffer(key, png, 'image/png');
    if (own?.kind === 'video') creatives.push({ ...own, variant: i, posterKey: key }); // poster = video thumbnail
    else creatives.push({ key, source: 'generated', mime: 'image/png', kind: 'image', variant: i });
  }

  const durationDays = Number(a.durationDays) || 0;
  const plan = {
    name: out.name || 'AI campaign',
    objective: finalObjective,
    objectiveLabel: OBJECTIVES[finalObjective].label,
    pageId,
    pageName: page?.name,
    instagramActorId: page?.instagram_business_account_id || null,
    leadFormId,
    dailyBudget: Math.max(100, Number(a.dailyBudget) || 500),
    durationDays,
    audience: { cities, radiusKm: 25, ageMin: age[0], ageMax: age[1], genders: gender, interests, advantageAudience: true },
    ads: ads.map((ad, i) => ({ angle: ad.angle, primaryText: ad.primaryText, headline: ad.headline, description: ad.description, cta: ad.cta, creativeIndex: i })),
    warnings,
  };
  await update(draft.id, { plan, creatives, status: 'ready', progress: null });
}

// ---------- 3. publish ----------

export async function publishDraft(draft) {
  const perms = await getPermissions(draft.ad_account_id).catch(() => ({ canManage: false }));
  if (!perms.canManage) {
    throw Object.assign(new Error('Reconnect Meta first (CRM → Meta Ads → Campaign Manager → Reconnect) — the app needs the "manage ads" permission to publish.'), { status: 409 });
  }
  await update(draft.id, { status: 'publishing', progress: 'Creating the campaign on Meta…', error: null });
  doPublish(draft).catch(async (err) => {
    console.error('[campaign-agent] publish failed:', err.message);
    await update(draft.id, { status: 'failed', error: err.message, progress: null });
  });
}

async function doPublish(draft) {
  const p = draft.plan;
  const images = [];
  const videos = [];
  for (const c of draft.creatives || []) {
    if (c.kind === 'video') {
      videos[c.variant] = { buffer: await getObjectBuffer(c.key), mime: c.mime, name: c.name };
      if (c.posterKey) images[c.variant] = { base64: (await getObjectBuffer(c.posterKey)).toString('base64') };
    } else images[c.variant] = { base64: (await getObjectBuffer(c.key)).toString('base64') };
  }
  if (videos.some(Boolean)) await update(draft.id, { progress: 'Uploading your video to Meta and waiting for it to process…' });
  const [first, ...rest] = p.ads;
  const start = new Date(Date.now() + 5 * 60e3);
  const result = await createFullCampaign({
    adAccountId: draft.ad_account_id,
    name: p.name,
    objective: p.objective,
    pageId: p.pageId,
    instagramActorId: p.instagramActorId || undefined,
    leadFormId: p.leadFormId || undefined,
    budgetType: 'daily',
    budget: p.dailyBudget,
    startTime: start.toISOString(),
    endTime: p.durationDays ? new Date(start.getTime() + p.durationDays * 86400e3).toISOString() : undefined,
    specialAdCategory: 'NONE',
    audience: p.audience,
    primaryText: first.primaryText,
    headline: first.headline,
    description: first.description,
    cta: p.objective === 'traffic' || p.objective === 'awareness' ? first.cta : undefined,
    image: images[first.creativeIndex],
    video: videos[first.creativeIndex],
    extraAds: rest.map((ad) => ({ primaryText: ad.primaryText, headline: ad.headline, description: ad.description, image: images[ad.creativeIndex], video: videos[ad.creativeIndex] })),
    activate: true,
  });
  const { actId } = await getAdAccountContext(draft.ad_account_id);
  const report = buildReport(draft, result, actId);
  await update(draft.id, { result, report, status: 'published', progress: null });
}

function buildReport(draft, result, actId) {
  const p = draft.plan;
  const s = draft.strategy || {};
  const total = p.durationDays ? p.dailyBudget * p.durationDays : null;
  const audience = p.audience;
  return `# Campaign published: ${p.name}

**Status on Meta:** ${result.status === 'ACTIVE' ? '🟢 Active — starts delivering within minutes (after Meta’s ad review, usually under 24 h)' : result.status}

## What I understood
> ${draft.brief}

${s.summary || ''}

## Strategy I chose
**${p.objectiveLabel}** — ${s.why || ''}
${(s.points || []).map((x) => `- ${x}`).join('\n')}

## Campaign settings
| | |
|---|---|
| Facebook page | ${p.pageName || p.pageId} ${p.instagramActorId ? '(+ Instagram)' : ''} |
| Budget | ₹${p.dailyBudget.toLocaleString('en-IN')} / day${total ? ` · about ₹${total.toLocaleString('en-IN')} total` : ''} |
| Runs for | ${p.durationDays ? `${p.durationDays} days` : 'until you stop it'} |
| Locations | ${audience.cities.length ? audience.cities.map((c) => c.name).join(', ') + ` (+${audience.radiusKm} km)` : 'India'} |
| Age / gender | ${audience.ageMin}–${audience.ageMax} · ${audience.genders} |
| Interests | ${audience.interests.map((i) => i.name).join(', ') || 'broad (Meta Advantage+)'} |

## Ads (A/B test — Meta shifts budget to the best one)
${p.ads.map((ad, i) => `### Ad ${i + 1} — ${ad.angle || ''}\n**${ad.headline || ''}**\n\n${ad.primaryText}\n\n_Creative: ${(draft.creatives || []).find((c) => c.variant === i)?.source === 'upload' ? 'your photo' : 'poster designed by the agent'}_`).join('\n\n')}

## On Meta
- Campaign ID: \`${result.campaignId}\` · Ad set: \`${result.adSetId}\` · Ads: ${(result.adIds || [result.adId]).map((x) => `\`${x}\``).join(', ')}
- Open in Ads Manager: https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${actId.replace('act_', '')}

${p.warnings?.length ? `## ⚠ Please check\n${p.warnings.map((w) => `- ${w}`).join('\n')}\n` : ''}
## Next steps
- Check results in 48 hours (Campaign Manager → expand the campaign → last 7 days).
- Keep the best ad, pause the weakest after ~3–4 days of data.
- If results are good, raise the budget by 20–30% at a time.`;
}

function mediaExt(mime) {
  return { 'image/png': 'png', 'image/jpeg': 'jpg', 'video/mp4': 'mp4', 'video/quicktime': 'mov' }[mime] || 'bin';
}

/** Swap one ad's image/poster for the owner's own image or video (from the preview). */
export async function replaceCreative(draft, variant, file) {
  const v = Number(variant);
  if (!draft.plan || !(draft.plan.ads || [])[v]) throw new Error('No such ad in this plan.');
  const key = `meta-agent/${draft.id}/upload-${Date.now()}-v${v}.${mediaExt(file.mimetype)}`;
  await uploadBuffer(key, file.buffer, file.mimetype);
  const kind = file.mimetype.startsWith('video/') ? 'video' : 'image';
  const current = (draft.creatives || []).find((c) => c.variant === v);
  // A replaced poster stays on as the video's thumbnail.
  const posterKey = kind === 'video' ? (current?.source === 'generated' ? current.key : current?.posterKey) : undefined;
  const creatives = [...(draft.creatives || []).filter((c) => c.variant !== v), { key, source: 'upload', mime: file.mimetype, kind, name: file.originalname, variant: v, ...(posterKey ? { posterKey } : {}) }].sort(
    (x, y) => x.variant - y.variant
  );
  await update(draft.id, { creatives, ...(draft.status === 'failed' ? { status: 'ready', error: null } : {}) });
}
