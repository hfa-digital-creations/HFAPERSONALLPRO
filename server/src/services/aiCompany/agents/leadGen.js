import crypto from 'node:crypto';
import { query } from '../../../config/db.js';
import { ai, orgName, requestApproval, notifyOwners } from '../helpers.js';

/**
 * AI Lead Generation agent. Every day it picks a few city × niche pairs,
 * searches the public web for local businesses, audits each one's online
 * presence, scores how much they need marketing, adds the good ones to the
 * CRM as leads, and drafts a personal first message pointing to a free
 * mini-audit page. First messages wait in Approvals unless the owner turns
 * on automatic outreach. Only public business information is used.
 */

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const digits = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d.length === 10 && /^[6-9]/.test(d) ? d : null; // Indian mobile only — landlines can't get WhatsApp
};
const domainOf = (u) => {
  try {
    return new URL(/^https?:/.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};
// Directory/marketplace pages are listings of businesses, not a business's own site.
const DIRECTORY = /justdial|indiamart|sulekha|tradeindia|google\.|facebook\.com|instagram\.com|youtube|wikipedia|zomato|swiggy|practo|magicbricks|99acres|housing\.com|tripadvisor|yelp|linkedin|nobroker|lybrate|quora|reddit|x\.com|twitter/i;

/** Today's city × niche pairs, rotating so every pair gets its turn. */
function pickPairs(limits, count = 3) {
  const cities = (limits.leadGenCities || []).filter(Boolean);
  const niches = (limits.leadGenNiches || []).filter(Boolean);
  const pairs = cities.flatMap((c) => niches.map((n) => ({ city: c, niche: n })));
  if (!pairs.length) return [];
  const day = Math.floor(Date.now() / 86400e3);
  return Array.from({ length: Math.min(count, pairs.length) }, (_, i) => pairs[(day * count + i) % pairs.length]);
}

async function searchBusinesses(niche, city) {
  const { webSearch } = await import('../../researchStudio.service.js');
  const queries = [`${niche} in ${city} Tamil Nadu contact phone`, `best ${niche} ${city} instagram`, `${niche} ${city} address phone number`];
  const results = [];
  for (const q of queries) {
    const r = await webSearch(q);
    if (!r) break;
    for (const x of r) if (!results.some((y) => y.url === x.url)) results.push(x);
  }
  if (!results.length) return [];
  const numbered = results.map((r, i) => `[${i + 1}] ${r.title} — ${r.url}\n${r.snippet}`).join('\n\n');
  const out = await ai(
    `From these web search results, list the individual local businesses (type: ${niche}) located in or near ${city}, Tamil Nadu.
Only real, specific businesses that are explicitly named in the results — never invent a business, phone, website or handle. Skip chains/franchises of national brands, directories themselves, and articles.
For each give only what the results actually show (null if not shown).
RESULTS:
${numbered}
Return ONLY JSON: [{"name": "...", "category": "${niche}", "city": "...", "website": "own website URL or null (not a directory page)", "instagram": "instagram URL/handle or null", "phone": "phone or null", "sourceUrl": "the result URL it came from", "notes": "anything useful shown, e.g. rating, reviews count, years in business"}]`,
    { json: true }
  );
  return Array.isArray(out) ? out : [];
}

/** One targeted search per business to find its own website / Instagram / phone. */
async function enrich(b) {
  if (b.website && b.phone && b.instagram) return { ...b, enriched: false };
  const { webSearch } = await import('../../researchStudio.service.js');
  const results = await webSearch(`"${b.name}" ${b.city || ''} contact`);
  if (!results?.length) return { ...b, enriched: false };
  const out = await ai(
    `Business: "${b.name}" (${b.category}, ${b.city}). From these search results, extract ONLY details that clearly belong to THIS exact business (same name and city). If unsure, use null. Never guess.
${results.map((r, i) => `[${i + 1}] ${r.title} — ${r.url}\n${r.snippet}`).join('\n\n')}
Return ONLY JSON: {"website": "its own site (not a directory) or null", "instagram": "its instagram URL or null", "phone": "its phone or null", "facebook": "its facebook page or null", "rating": "e.g. 4.3 (120 reviews) or null"}`,
    { json: true }
  ).catch(() => ({}));
  return {
    ...b,
    website: b.website || (out.website && !DIRECTORY.test(out.website) ? out.website : null),
    instagram: b.instagram || out.instagram || null,
    phone: b.phone || out.phone || null,
    facebook: out.facebook || null,
    rating: out.rating || null,
    enriched: true,
  };
}

async function auditWebsite(url) {
  if (!url || DIRECTORY.test(url)) return { hasWebsite: false };
  try {
    const { basicSeoAudit } = await import('../../research.service.js');
    const report = await basicSeoAudit(/^https?:/.test(url) ? url : `https://${url}`, 'lead research');
    const score = Number((report.match(/On-page SEO: (\d+)/) || [])[1] || 0);
    const issues = report.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
    return { hasWebsite: true, seoScore: score, issues: issues.slice(0, 8), mobileFriendly: !issues.some((i) => /viewport/i.test(i)) };
  } catch (err) {
    return { hasWebsite: true, unreachable: true, error: err.message.slice(0, 120) };
  }
}

async function alreadyKnown(orgId, b) {
  const phone = digits(b.phone);
  const domain = b.website && !DIRECTORY.test(b.website) ? domainOf(b.website) : null;
  const { rows } = await query(
    `SELECT 1 FROM clients WHERE organization_id = $1 AND (
        ($2::text IS NOT NULL AND right(regexp_replace(coalesce(phone, ''), '\\D', '', 'g'), 10) = $2)
        OR lower(coalesce(company, name)) = lower($3))
     UNION ALL
     SELECT 1 FROM do_not_contact WHERE organization_id = $1 AND (($2::text IS NOT NULL AND phone = $2) OR ($4::text IS NOT NULL AND domain = $4))
     LIMIT 1`,
    [orgId, phone, b.name, domain]
  );
  return rows.length > 0;
}

async function scoreProspect(b, audit, company) {
  return ai(
    `You are the lead researcher at ${company}, a digital marketing agency in Salem, Tamil Nadu (services: social media management & reels, Meta/Google ads, websites, SEO, shoots, branding).
Assess this local business as a prospect, using ONLY the facts below.
BUSINESS: ${JSON.stringify(b)}
WEBSITE AUDIT: ${JSON.stringify(audit)}
IMPORTANT — be honest about evidence: we only ran web searches. "No website found" means we did not find one, NOT that they don't have one. Write gaps as "we couldn't find a website for X online" — never "X lacks/has no website". Only state a website problem if the audit actually checked their site.
Score 0-100 (use the full range; most businesses should land between 30 and 80):
- +: clearly an active, real local business (address, reviews, recent activity); a CHECKED website with real problems; an Instagram that exists but is weak; no website found despite clear signs of an established business.
- −: no way to contact them (no phone AND no Instagram/Facebook) → at most 45; very thin facts (only a name) → at most 40; already looks well-marketed (good site + active Instagram) → at most 35; national chain/franchise → at most 15.
"gaps" is shown TO THE BUSINESS OWNER on their free audit page: 1-2 short sentences only about their online presence (what we found / couldn't find / problems on their site). Never mention contact details, outreach, scores or our sales process in "gaps" — put that in "reason".
Return ONLY JSON: {"score": 0-100, "gaps": "...", "services": "the 1-3 services we'd pitch", "reason": "internal: why this score"}`,
    { json: true }
  );
}

/**
 * The first message. With the owner's template (Settings → Lead Gen message)
 * the AI writes ONLY the {observation} line and everything else is their
 * exact words; with no template the AI writes the whole message.
 */
export async function draftOutreach(p, company, auditUrl, template = '') {
  if (String(template || '').trim()) {
    const observation = template.includes('{observation}')
      ? (
          await ai(
            `Write ONE short, friendly sentence (max 30 words) for a WhatsApp message to the owner of "${p.business_name}" (${p.category}, ${p.city}), saying the one most useful thing we noticed about their online presence.
Facts: ${p.gaps}
Honesty: if we "couldn't find" something, say "we couldn't find…" — never "you don't have…". No greeting and do not start with their name — the message already greets them; start straight with the observation, e.g. "We couldn’t find a website for your bakery online…". No offers, no flattery, no claims of being their customer. Simple English (a little Tanglish is fine). Return only the sentence.`
          ).catch(() => firstSentence(p.gaps)) // AI busy: the research note's own first sentence (already honest)
        )
          .trim()
          .replace(/^"|"$/g, '')
      : '';
    const fill = { business: p.business_name, category: p.category || '', city: p.city || '', company, observation, audit_link: auditUrl || '' };
    // No audit page available (no public address) → drop the line that would show an empty link.
    const usable = auditUrl ? template : template.split('\n').filter((line) => !line.includes('{audit_link}')).join('\n');
    let text = usable.replace(/\{(business|category|city|company|observation|audit_link)\}/g, (_, k) => fill[k]);
    return stripLinks(text);
  }
  return ai(
    `Write the FIRST WhatsApp message from ${company} (digital marketing agency, Salem) to the owner of "${p.business_name}" (${p.category}, ${p.city}). We have never spoken.
What we noticed (facts only): ${p.gaps}
Keep the same honesty as these notes: if we "couldn't find" something, say "we couldn't find…" — never "you don't have…".
Rules: Tanglish + simple English; 3-5 short lines; warm, confident and persuasive (a real person, not a bot); mention ONE specific thing we noticed and the result we could get them; offer a free 10-minute chat and invite them to reply; end with an easy question that makes them want to answer. Do not mention unsubscribing or "STOP". NEVER include any link, URL or website address. No fake offers, discounts or guarantees, and no fake familiarity — never claim to be their customer, a fan, or to have visited/tasted/used anything. Introduce us honestly as a digital marketing agency in Salem.
Return only the message.`
  ).then(stripLinks);
}

/** The first message must never carry a link (owner's rule) — remove any that slip in. */
function stripLinks(text) {
  return String(text || '')
    .replace(/(https?:\/\/|www\.)\S+/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function findProspects(input, ctx) {
  const { limits, organizationId, dryRun } = ctx;
  if (!limits.leadGenEnabled && !input.force) return { summary: 'Lead generation is switched off in Settings.', skipped: true };
  const { rows: today } = await query(
    `SELECT count(*)::int AS n FROM lead_prospects WHERE organization_id = $1 AND created_at > date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`,
    [organizationId]
  );
  const budget = Math.max(0, Math.min(Number(input.count) || limits.prospectsPerDay, limits.prospectsPerDay) - (input.count ? 0 : today[0].n));
  if (!budget) return { summary: `Daily prospect limit (${limits.prospectsPerDay}) already reached.`, skipped: true };
  const pairs = input.niche || input.city ? [{ niche: input.niche || limits.leadGenNiches[0], city: input.city || limits.leadGenCities[0] }] : pickPairs(limits);
  if (!pairs.length) return { summary: 'Add cities and business types in AI Company → Settings.', skipped: true };

  const company = await orgName(organizationId);
  const { publicBaseUrl } = await import('../../publicMedia.service.js');
  const base = publicBaseUrl();
  const found = [];
  let added = 0;
  let qualified = 0;

  for (const pair of pairs) {
    if (found.length >= budget) break;
    const businesses = await searchBusinesses(pair.niche, pair.city);
    for (const raw of businesses) {
      if (found.length >= budget) break;
      if (!raw?.name) continue;
      const dedupeKey = `${norm(raw.name)}|${norm(raw.city || pair.city)}`.slice(0, 300);
      const seen = await query('SELECT 1 FROM lead_prospects WHERE organization_id = $1 AND dedupe_key = $2', [organizationId, dedupeKey]);
      if (seen.rows.length || found.some((f) => `${norm(f.name)}|${norm(f.city)}` === dedupeKey) || (await alreadyKnown(organizationId, raw))) continue;
      const b = await enrich({ ...raw, city: raw.city || pair.city, category: raw.category || pair.niche });
      // A phone/Instagram already matched to a different business is a mix-up — don't trust it.
      const igKey = (v) => String(v || '').toLowerCase().replace(/^.*instagram\.com\//, '').replace(/[@/]/g, '');
      if (b.instagram && found.some((f) => f.instagram && igKey(f.instagram) === igKey(b.instagram))) b.instagram = null;
      if (b.phone && found.some((f) => f.phone && f.phone === digits(b.phone))) b.phone = null;
      if (b.phone && (await alreadyKnown(organizationId, b))) continue;

      const audit = await auditWebsite(b.website);
      audit.instagram = b.instagram ? 'found' : 'not found in search';
      if (b.facebook) audit.facebook = 'found';
      if (b.rating) audit.rating = b.rating;
      if (b.notes) audit.notes = b.notes;
      const s = await scoreProspect(b, audit, company);
      let score = Math.max(0, Math.min(100, Math.round(Number(s.score) || 0)));
      // Hard caps the model can't talk its way past: we must be able to reach them.
      const phone = digits(b.phone);
      if (!phone && !b.instagram && !b.facebook) score = Math.min(score, 40);
      else if (!phone) score = Math.min(score, 54); // reachable only by DM — kept, but below the auto-lead line
      if (audit.hasWebsite && !audit.unreachable && (audit.seoScore ?? 0) >= 90 && b.instagram) score = Math.min(score, 35);
      const good = score >= limits.leadGenMinScore;
      const row = {
        name: b.name,
        category: b.category || pair.niche,
        city: b.city || pair.city,
        website: b.website && !DIRECTORY.test(b.website) ? b.website : null,
        instagram: b.instagram || null,
        phone: digits(b.phone),
        score,
        gaps: s.gaps,
        services: s.services,
        reason: s.reason,
        sourceUrl: b.sourceUrl,
      };
      found.push({ ...row, good });
      if (dryRun) continue;

      const token = crypto.randomBytes(12).toString('base64url');
      const { rows } = await query(
        `INSERT INTO lead_prospects (organization_id, business_name, category, city, website, instagram, phone, source_url, dedupe_key, audit, gaps, services, score, status, public_token)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) ON CONFLICT (organization_id, dedupe_key) DO NOTHING RETURNING *`,
        [organizationId, row.name.slice(0, 200), row.category, row.city, row.website, row.instagram, row.phone, row.sourceUrl, dedupeKey, JSON.stringify({ ...audit, reason: row.reason }), row.gaps, row.services, score, good ? 'qualified' : 'skipped', token]
      );
      const p = rows[0];
      if (!p) continue;
      added++;
      if (!good) continue;
      qualified++;

      // Into the CRM as a lead, so qualification and sales follow-up pick it up.
      const lead = await query(
        `INSERT INTO clients (organization_id, name, company, phone, city, website, status, source, requirement_details, ai_services_interested, notes)
         VALUES ($1, $2, $2, $3, $4, $5, 'lead', 'AI Lead Gen', $6, $7, $8) RETURNING id`,
        [organizationId, row.name.slice(0, 200), row.phone, row.city, row.website, `Prospect found by AI: ${row.gaps}`, row.services, `Found by the AI Lead Gen agent (score ${score}/100). Source: ${row.sourceUrl || 'web search'}`]
      );
      await query('UPDATE lead_prospects SET client_id = $2 WHERE id = $1', [p.id, lead.rows[0].id]);
    }
  }

  // Outreach drafts for today's best new prospects that we can actually reach.
  const outreach = dryRun ? { drafted: 0 } : await queueOutreach(ctx, company, base);
  return {
    summary: dryRun
      ? `Dry run: found ${found.length} prospect(s), ${found.filter((f) => f.good).length} good enough to add (${pairs.map((p) => `${p.niche} in ${p.city}`).join(', ')}).`
      : `Found ${added} new prospect(s) (${pairs.map((p) => `${p.niche} in ${p.city}`).join(', ')}); ${qualified} added to CRM as leads; ${outreach.drafted} first message(s) ${limits.leadGenAutoOutreach ? 'sent' : 'waiting for your approval'}.`,
    output: { pairs, found, outreach },
  };
}

/** Drafts (and, with auto-outreach, sends) first messages, within the daily cap. */
async function queueOutreach(ctx, company, base) {
  const { limits, organizationId } = ctx;
  const { rows: sentToday } = await query(
    `SELECT count(*)::int AS n FROM lead_prospects WHERE organization_id = $1 AND (contacted_at > now() - interval '24 hours' OR (outreach_text IS NOT NULL AND status = 'qualified'))`,
    [organizationId]
  );
  const room = Math.max(0, limits.outreachPerDay - sentToday[0].n);
  if (!room) return { drafted: 0, note: 'daily outreach limit reached' };
  const { rows: ready } = await query(
    `SELECT * FROM lead_prospects WHERE organization_id = $1 AND status = 'qualified' AND phone IS NOT NULL AND outreach_text IS NULL ORDER BY score DESC LIMIT $2`,
    [organizationId, room]
  );
  let drafted = 0;
  for (const p of ready) {
    const auditUrl = base && p.public_token ? `${base}/api/public/audit/${p.public_token}` : null;
    // First contact is a plain enquiry — never a link (owner's rule). Replies are handled by the WhatsApp auto-reply AI.
    const text = await draftOutreach(p, company, null, limits.leadGenMessageTemplate);
    await query('UPDATE lead_prospects SET outreach_text = $2 WHERE id = $1', [p.id, text]);
    if (limits.leadGenAutoOutreach) await sendOutreach(organizationId, p.id);
    else
      await requestApproval(ctx, {
        kind: 'lead_outreach',
        summary: `Send first WhatsApp to ${p.business_name} (${p.category}, ${p.city}, score ${p.score})? "${text.replace(/\s+/g, ' ').slice(0, 160)}…"`,
        payload: { prospectId: p.id },
      });
    drafted++;
  }
  return { drafted };
}

/** Sends the drafted first message (used by Approvals and auto-outreach). */
export async function sendOutreach(organizationId, prospectId) {
  const { rows } = await query('SELECT * FROM lead_prospects WHERE id = $1 AND organization_id = $2', [prospectId, organizationId]);
  const p = rows[0];
  if (!p) throw new Error('Prospect not found');
  if (p.status === 'contacted' || p.contacted_at) return 'Already contacted.';
  if (!p.phone || !p.outreach_text) throw new Error('No phone number or message for this prospect.');
  const dnc = await query('SELECT 1 FROM do_not_contact WHERE organization_id = $1 AND phone = $2', [organizationId, p.phone]);
  if (dnc.rows.length) throw new Error('This number is on the do-not-contact list.');
  const wa = await import('../../whatsappWeb.service.js');
  const account = await wa.getAutomationDefaultAccount();
  await wa.sendMessageByPhone({ accountId: account.id, phone: `91${p.phone}`, body: p.outreach_text, senderType: 'ai' });
  await query(`UPDATE lead_prospects SET status = 'contacted', contacted_at = now() WHERE id = $1`, [p.id]);
  if (p.client_id) await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [p.client_id, `AI Lead Gen first message sent:\n${p.outreach_text}`]);
  return `Message sent to ${p.business_name}.`;
}

/** Monday: how lead gen did last week (for the CEO). */
async function leadGenReport(_input, ctx) {
  const { rows } = await query(
    `SELECT count(*)::int AS found, count(*) FILTER (WHERE status <> 'skipped')::int AS qualified,
            count(*) FILTER (WHERE contacted_at IS NOT NULL)::int AS contacted, count(*) FILTER (WHERE status IN ('replied', 'converted'))::int AS replied
     FROM lead_prospects WHERE organization_id = $1 AND created_at > now() - interval '7 days'`,
    [ctx.organizationId]
  );
  const r = rows[0];
  await notifyOwners(ctx.organizationId, 'Lead Gen weekly', `Found ${r.found}, qualified ${r.qualified}, contacted ${r.contacted}, replied ${r.replied}.`, '/ai-company?tab=leadgen');
  return { summary: `Last 7 days: found ${r.found}, qualified ${r.qualified}, contacted ${r.contacted}, replied ${r.replied}.`, output: r };
}

export const leadGen = {
  name: 'AI Lead Generator',
  role: 'Finds local businesses that need marketing, audits them, adds them as leads, drafts first messages',
  tasks: { find_prospects: findProspects, lead_gen_report: leadGenReport },
};

function firstSentence(text) {
  const t = String(text || '').trim();
  return (t.match(/^[^.!?]*[.!?]/) || [t])[0].trim() || 'We had a quick look at your online presence.';
}
