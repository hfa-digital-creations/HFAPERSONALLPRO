import { query } from '../config/db.js';
import { getIo } from '../sockets/index.js';
import { routeLead } from './metaLeadRouting.service.js';
import { notifyUser } from './notification.service.js';
import { triggerLeadWelcome } from './leadWelcome.service.js';
import { fireAutomationEvent } from './automationEvents.service.js';

// Meta's documented standard Lead Ads field keys — anything else a form
// asks (a custom question) falls through to custom_fields instead of
// being dropped. raw_payload keeps the untouched field_data array too, so
// nothing is ever lost even if this mapping is wrong or incomplete for a
// given form.
const KNOWN_FIELD_MAP = {
  full_name: 'full_name',
  first_name: 'first_name',
  last_name: 'last_name',
  email: 'email',
  phone_number: 'phone',
  city: 'city',
  state: 'state',
  country: 'country',
  post_code: 'zip_code',
  zip_code: 'zip_code',
  company_name: 'company',
  job_title: 'job_title',
};

function mapFieldData(fieldData = []) {
  const mapped = {};
  const custom = {};
  for (const { name, values } of fieldData) {
    const value = values?.[0] ?? null;
    const column = KNOWN_FIELD_MAP[name];
    if (column) mapped[column] = value;
    else custom[name] = value;
  }
  return { mapped, custom };
}

// Exact-match dedup on phone/email, per the product spec's own definition
// ("Match using: Mobile Number, Email, Meta Lead ID") — no fuzzy matching
// invented on top of that. Returns the matched row (not just an id) so
// ingestLead() can log which field matched and notify the existing
// owner, if any (Phase 49).
async function findExistingClient(email, phone) {
  if (!email && !phone) return null;
  const { rows } = await query(
    `SELECT id, owner_id,
            ($1::text IS NOT NULL AND email = $1) AS email_matched,
            ($2::text IS NOT NULL AND phone = $2) AS phone_matched
     FROM clients WHERE ($1::text IS NOT NULL AND email = $1) OR ($2::text IS NOT NULL AND phone = $2) LIMIT 1`,
    [email || null, phone || null]
  );
  return rows[0] || null;
}

/**
 * Turns one raw Meta leadgen object (from meta.service.js's
 * getLeadgenLead/getFormLeads — same field shape either way) into a
 * meta_leads row and a linked CRM client. The one place a Meta lead
 * becomes a CRM record — both the webhook handler and manual sync call
 * this so there's no duplicated logic between the two entry points.
 * Idempotent on meta_lead_id: a second delivery of the same lead (Meta
 * retries webhooks) updates the raw snapshot but does not re-fire
 * client-creation/activity/socket side effects.
 */
export async function ingestLead(rawLead, { pageDbId, formDbId, userId = null, triggerWelcome = true }) {
  const { rows: existingRows } = await query('SELECT id, client_id FROM meta_leads WHERE meta_lead_id = $1', [rawLead.id]);
  const alreadyIngested = existingRows[0]?.client_id;

  const { mapped, custom } = mapFieldData(rawLead.field_data);

  const { rows: upserted } = await query(
    `INSERT INTO meta_leads (
       meta_lead_id, page_id, form_id, campaign_id, campaign_name, ad_set_id, ad_id, ad_name,
       full_name, first_name, last_name, email, phone, city, state, country, zip_code, company, job_title,
       custom_fields, raw_payload, created_time, synced_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,now())
     ON CONFLICT (meta_lead_id) DO UPDATE SET
       campaign_name = COALESCE(EXCLUDED.campaign_name, meta_leads.campaign_name),
       ad_name = COALESCE(EXCLUDED.ad_name, meta_leads.ad_name),
       raw_payload = EXCLUDED.raw_payload,
       synced_at = now()
     RETURNING *`,
    [
      rawLead.id,
      pageDbId,
      formDbId,
      rawLead.campaign_id || null,
      rawLead.campaign_name || null,
      rawLead.adset_id || null,
      rawLead.ad_id || null,
      rawLead.ad_name || null,
      mapped.full_name || null,
      mapped.first_name || null,
      mapped.last_name || null,
      mapped.email || null,
      mapped.phone || null,
      mapped.city || null,
      mapped.state || null,
      mapped.country || null,
      mapped.zip_code || null,
      mapped.company || null,
      mapped.job_title || null,
      JSON.stringify(custom),
      JSON.stringify(rawLead),
      rawLead.created_time || null,
    ]
  );
  const metaLead = upserted[0];

  if (alreadyIngested) {
    return metaLead; // already turned into a client on a prior delivery — no repeat side effects
  }

  const name = mapped.full_name || [mapped.first_name, mapped.last_name].filter(Boolean).join(' ') || 'Meta Ads Lead';
  const existingMatch = await findExistingClient(mapped.email, mapped.phone);
  let clientId = existingMatch?.id || null;

  if (existingMatch) {
    await query(
      `INSERT INTO client_activities (client_id, type, content, created_by)
       VALUES ($1, 'note', $2, $3)`,
      [
        clientId,
        `New Meta Ads lead matched this existing contact — Campaign: ${rawLead.campaign_name || rawLead.campaign_id || 'unknown'}, Form: ${rawLead.form_id}.`,
        userId,
      ]
    );
    const matchedField = existingMatch.email_matched && existingMatch.phone_matched ? 'both' : existingMatch.email_matched ? 'email' : 'phone';
    await query(
      `INSERT INTO meta_lead_routing_log (meta_lead_id, client_id, event_type, duplicate_match_field, reason)
       VALUES ($1, $2, 'duplicate', $3, $4)`,
      [metaLead.id, clientId, matchedField, `Matched existing contact on ${matchedField}`]
    );
    if (existingMatch.owner_id) {
      await notifyUser(existingMatch.owner_id, {
        title: 'New Meta lead for your contact',
        body: `${name} submitted a new Meta Ads lead (Campaign: ${rawLead.campaign_name || rawLead.campaign_id || 'unknown'}) — matched your existing contact.`,
        link: '/crm?tab=meta',
      });
    }
  } else {
    const { rows: created } = await query(
      `INSERT INTO clients (name, email, phone, company, status, source, owner_id)
       VALUES ($1, $2, $3, $4, 'lead', 'meta_ads', NULL)
       RETURNING id`,
      [name, mapped.email || null, mapped.phone || null, mapped.company || null]
    );
    clientId = created[0].id;
    await query(
      `INSERT INTO client_activities (client_id, type, content, created_by)
       VALUES ($1, 'note', $2, $3)`,
      [
        clientId,
        `Created from a Meta Ads lead — Campaign: ${rawLead.campaign_name || rawLead.campaign_id || 'unknown'}, Form: ${rawLead.form_id}.`,
        userId,
      ]
    );
    await routeLead({ id: clientId }, metaLead);
    // Real-time arrivals only — a manual bulk sync (syncPageLeads passes
    // triggerWelcome:false) can pull in leads from weeks ago, and
    // "welcoming" someone who already submitted a form a month back
    // would read as broken, not helpful.
    if (triggerWelcome) await triggerLeadWelcome(clientId);

    fireAutomationEvent('lead.created', {
      clientId,
      name,
      email: mapped.email || null,
      phone: mapped.phone || null,
      source: 'meta_ads',
    }).catch((err) => console.error('[automation-events] lead.created failed:', err.message));
  }

  await query('UPDATE meta_leads SET client_id = $2 WHERE id = $1', [metaLead.id, clientId]);
  metaLead.client_id = clientId;

  getIo()?.emit('crm:meta-lead', { metaLead, clientId });

  return metaLead;
}
