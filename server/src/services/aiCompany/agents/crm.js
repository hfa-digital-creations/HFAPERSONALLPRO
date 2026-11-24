import { query } from '../../../config/db.js';
import { notifyOwners, logClientActivity } from '../helpers.js';

/**
 * AI CRM Manager — keeps the pipeline moving and the data clean, every day:
 *  - closes deals WON when the client has paid (and the lead becomes an
 *    active client, which starts onboarding), LOST when the lead opted out,
 *    is unfit or has been silent 60+ days;
 *  - makes sure every hot/warm lead has a deal and every lead has an owner;
 *  - flags stalled deals (no contact in 10 days) and duplicate contacts
 *    (same phone — flagged only, never merged: merging deletes data).
 * crmMetrics() gives the live numbers for the CRM page and the Dashboard.
 */

const PHONE10 = (col) => `right(regexp_replace(coalesce(${col}, ''), '\\D', '', 'g'), 10)`;
const LAST_TOUCH = `GREATEST(
  c.created_at,
  COALESCE((SELECT max(a.created_at) FROM client_activities a WHERE a.client_id = c.id), c.created_at),
  COALESCE((SELECT max(m.created_at) FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id WHERE ct.client_id = c.id), c.created_at))`;

async function stages(orgId) {
  const { rows } = await query(
    `SELECT s.id, s.name, s.is_won, s.is_lost, s.sort_order, p.id AS pipeline_id FROM pipeline_stages s JOIN pipelines p ON p.id = s.pipeline_id ORDER BY p.is_default DESC, s.sort_order`
  );
  const first = rows.find((s) => !s.is_won && !s.is_lost);
  return {
    first,
    won: (pipelineId) => rows.find((s) => s.pipeline_id === pipelineId && s.is_won),
    lost: (pipelineId) => rows.find((s) => s.pipeline_id === pipelineId && s.is_lost),
  };
}

async function people(orgId) {
  const { rows } = await query(
    `SELECT u.id, u.name, (SELECT count(*)::int FROM clients c WHERE c.owner_id = u.id AND c.deleted_at IS NULL AND c.status = 'lead') AS leads
     FROM users u WHERE u.is_active AND u.organization_id = $1 AND u.role IN ('admin', 'owner', 'employee') ORDER BY leads, u.created_at`,
    [orgId]
  );
  return rows;
}

async function crmDaily(_input, ctx) {
  const { organizationId: orgId, dryRun } = ctx;
  const st = await stages(orgId);
  const did = { won: [], lost: [], dealsCreated: [], ownersAssigned: [], stalled: [], duplicates: [] };

  // 1) WON: open deal whose client has a paid invoice since the deal started.
  const { rows: won } = await query(
    `SELECT d.id, d.pipeline_id, d.title, c.id AS client_id, c.name, c.status FROM deals d JOIN clients c ON c.id = d.client_id JOIN pipeline_stages s ON s.id = d.stage_id
     WHERE d.organization_id = $1 AND d.deleted_at IS NULL AND NOT s.is_won AND NOT s.is_lost
       AND EXISTS (SELECT 1 FROM invoices i WHERE i.client_id = c.id AND i.deleted_at IS NULL AND i.status = 'paid' AND i.updated_at >= d.created_at - interval '1 day')`,
    [orgId]
  );
  for (const d of won) {
    const stage = st.won(d.pipeline_id);
    if (!stage) continue;
    did.won.push(d.name);
    if (dryRun) continue;
    await query(`UPDATE deals SET stage_id = $2, updated_at = now() WHERE id = $1`, [d.id, stage.id]);
    if (d.status === 'lead') await query(`UPDATE clients SET status = 'active', updated_at = now() WHERE id = $1`, [d.client_id]);
    await logClientActivity(d.client_id, `AI CRM: deal "${d.title}" closed WON (invoice paid). Client is now active — onboarding starts automatically.`);
  }

  // 2) LOST: opted out / unfit, or silent for 60+ days.
  const { rows: lost } = await query(
    `SELECT d.id, d.pipeline_id, d.title, c.id AS client_id, c.name,
            CASE WHEN c.qualification_grade = 'unfit' THEN COALESCE(c.qualification_reason, 'marked unfit') ELSE 'no contact for 60+ days' END AS reason
     FROM deals d JOIN clients c ON c.id = d.client_id JOIN pipeline_stages s ON s.id = d.stage_id
     WHERE d.organization_id = $1 AND d.deleted_at IS NULL AND NOT s.is_won AND NOT s.is_lost AND c.status = 'lead'
       AND (c.qualification_grade = 'unfit' OR ${LAST_TOUCH} < now() - interval '60 days')`,
    [orgId]
  );
  for (const d of lost) {
    const stage = st.lost(d.pipeline_id);
    if (!stage) continue;
    did.lost.push(`${d.name} (${d.reason})`);
    if (dryRun) continue;
    await query(`UPDATE deals SET stage_id = $2, notes = trim(coalesce(notes, '') || E'\\n' || $3), updated_at = now() WHERE id = $1`, [d.id, stage.id, `Closed lost by AI CRM: ${d.reason}`]);
    await logClientActivity(d.client_id, `AI CRM: deal "${d.title}" closed LOST — ${d.reason}.`);
  }

  // 3) Every hot / warm lead gets a deal (hot ones usually already have one from qualification).
  const { rows: noDeal } = await query(
    `SELECT c.id, c.name, c.company, c.qualification_grade AS grade, c.ai_services_interested FROM clients c
     WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'lead' AND c.qualification_grade IN ('hot', 'warm')
       AND NOT EXISTS (SELECT 1 FROM deals d WHERE d.client_id = c.id AND d.deleted_at IS NULL) LIMIT 50`,
    [orgId]
  );
  for (const c of noDeal) {
    did.dealsCreated.push(c.name);
    if (dryRun || !st.first) continue;
    await query(`INSERT INTO deals (organization_id, client_id, pipeline_id, stage_id, title, value, notes) VALUES ($1, $2, $3, $4, $5, 0, $6)`, [
      orgId,
      c.id,
      st.first.pipeline_id,
      st.first.id,
      `${c.company || c.name}${c.ai_services_interested ? ` — ${c.ai_services_interested}` : ''}`.slice(0, 200),
      `Created by AI CRM for a ${c.grade} lead.`,
    ]);
  }

  // 4) Every open lead has an owner: the AI-recommended one, else the least loaded person.
  const team = await people(orgId);
  const { rows: unowned } = await query(
    `SELECT c.id, c.name, c.ai_recommended_owner_id FROM clients c WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'lead' AND c.owner_id IS NULL ORDER BY c.created_at LIMIT 200`,
    [orgId]
  );
  const load = new Map(team.map((p) => [p.id, p.leads]));
  for (const c of unowned) {
    if (!team.length) break;
    const owner = c.ai_recommended_owner_id && load.has(c.ai_recommended_owner_id) ? c.ai_recommended_owner_id : [...load.entries()].sort((a, b) => a[1] - b[1])[0][0];
    load.set(owner, (load.get(owner) || 0) + 1);
    did.ownersAssigned.push(`${c.name} → ${team.find((p) => p.id === owner)?.name}`);
    if (!dryRun) await query(`UPDATE clients SET owner_id = $2 WHERE id = $1 AND owner_id IS NULL`, [c.id, owner]);
  }

  // 5) Stalled open deals: no contact for 10+ days.
  const { rows: stalled } = await query(
    `SELECT d.title, c.name, c.owner_id, ${LAST_TOUCH} AS last_touch FROM deals d JOIN clients c ON c.id = d.client_id JOIN pipeline_stages s ON s.id = d.stage_id
     WHERE d.organization_id = $1 AND d.deleted_at IS NULL AND NOT s.is_won AND NOT s.is_lost AND ${LAST_TOUCH} < now() - interval '10 days'
     ORDER BY last_touch LIMIT 30`,
    [orgId]
  );
  did.stalled = stalled.map((s) => `${s.name} (${Math.floor((Date.now() - new Date(s.last_touch)) / 86400e3)} days)`);

  // 6) Duplicate contacts — same phone on more than one record (flag only).
  const { rows: dups } = await query(
    `SELECT ${PHONE10('phone')} AS phone, string_agg(name, ' / ' ORDER BY created_at) AS names, count(*)::int AS n FROM clients
     WHERE organization_id = $1 AND deleted_at IS NULL AND length(${PHONE10('phone')}) = 10 GROUP BY 1 HAVING count(*) > 1 LIMIT 20`,
    [orgId]
  );
  did.duplicates = dups.map((d) => `${d.names} (${d.phone})`);

  if (!dryRun && (did.won.length || did.stalled.length || did.duplicates.length)) {
    const lines = [
      did.won.length && `🎉 Won: ${did.won.join(', ')}`,
      did.stalled.length && `⏳ Stalled deals (10+ days, no contact): ${did.stalled.slice(0, 8).join(', ')}`,
      did.duplicates.length && `👥 Possible duplicates to merge by hand: ${did.duplicates.slice(0, 5).join('; ')}`,
    ].filter(Boolean);
    await notifyOwners(orgId, 'CRM update', lines.join('\n'), '/crm');
  }
  const parts = [
    did.won.length && `${did.won.length} won`,
    did.lost.length && `${did.lost.length} closed lost`,
    did.dealsCreated.length && `${did.dealsCreated.length} deal(s) created`,
    did.ownersAssigned.length && `${did.ownersAssigned.length} lead(s) assigned`,
    did.stalled.length && `${did.stalled.length} stalled`,
    did.duplicates.length && `${did.duplicates.length} duplicate(s) flagged`,
  ].filter(Boolean);
  return { summary: `${dryRun ? 'Dry run: ' : ''}CRM tidied${parts.length ? ` — ${parts.join(', ')}` : ': nothing needed'}.`, output: did };
}

/** Live CRM numbers (also used by the Dashboard). */
export async function crmMetrics(orgId) {
  const [funnel, sources, conv, response, flags] = await Promise.all([
    query(
      `SELECT s.name, s.sort_order, s.is_won, s.is_lost, count(d.id)::int AS deals, COALESCE(sum(d.value), 0)::float AS value
       FROM pipeline_stages s JOIN pipelines p ON p.id = s.pipeline_id AND p.is_default
       LEFT JOIN deals d ON d.stage_id = s.id AND d.deleted_at IS NULL AND d.organization_id = $1
       GROUP BY s.id ORDER BY s.sort_order`,
      [orgId]
    ),
    query(
      `SELECT COALESCE(NULLIF(source, ''), 'Unknown') AS source, count(*)::int AS leads,
              count(*) FILTER (WHERE status = 'active')::int AS converted
       FROM clients WHERE organization_id = $1 AND deleted_at IS NULL AND created_at > now() - interval '90 days' GROUP BY 1 ORDER BY leads DESC LIMIT 8`,
      [orgId]
    ),
    query(
      `SELECT count(*)::int AS leads_90d, count(*) FILTER (WHERE status = 'active')::int AS won_90d,
              count(*) FILTER (WHERE created_at > now() - interval '30 days')::int AS leads_30d,
              count(*) FILTER (WHERE created_at > now() - interval '60 days' AND created_at <= now() - interval '30 days')::int AS leads_prev_30d,
              count(*) FILTER (WHERE status = 'lead' AND qualification_grade = 'hot')::int AS hot,
              count(*) FILTER (WHERE status = 'lead' AND qualification_grade = 'warm')::int AS warm,
              count(*) FILTER (WHERE status = 'lead' AND owner_id IS NULL)::int AS unassigned
       FROM clients WHERE organization_id = $1 AND deleted_at IS NULL AND created_at > now() - interval '90 days'`,
      [orgId]
    ),
    // Median minutes from a client's WhatsApp message to our next reply (last 30 days).
    query(
      `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY mins) AS median_mins, count(*)::int AS samples FROM (
         SELECT EXTRACT(EPOCH FROM (SELECT min(o.created_at) FROM whatsapp_web_messages o WHERE o.chat_id = m.chat_id AND o.direction = 'outbound' AND o.created_at > m.created_at) - m.created_at) / 60 AS mins
         FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id JOIN clients c ON c.id = ct.client_id
         WHERE c.organization_id = $1 AND m.direction = 'inbound' AND NOT ch.is_group AND m.created_at > now() - interval '30 days') x WHERE mins IS NOT NULL`,
      [orgId]
    ),
    query(
      `SELECT (SELECT count(*)::int FROM deals d JOIN clients c ON c.id = d.client_id JOIN pipeline_stages s ON s.id = d.stage_id
               WHERE d.organization_id = $1 AND d.deleted_at IS NULL AND NOT s.is_won AND NOT s.is_lost AND ${LAST_TOUCH} < now() - interval '10 days') AS stalled`,
      [orgId]
    ),
  ]);
  const f = funnel.rows;
  const wonDeals = f.filter((s) => s.is_won).reduce((a, s) => a + s.deals, 0);
  const lostDeals = f.filter((s) => s.is_lost).reduce((a, s) => a + s.deals, 0);
  const c = conv.rows[0];
  return {
    funnel: f.map((s) => ({ stage: s.name, deals: s.deals, value: Math.round(s.value), won: s.is_won, lost: s.is_lost })),
    openPipelineValue: Math.round(f.filter((s) => !s.is_won && !s.is_lost).reduce((a, s) => a + s.value, 0)),
    winRate: wonDeals + lostDeals ? Math.round((wonDeals / (wonDeals + lostDeals)) * 100) : null,
    leadToClient90d: c.leads_90d ? Math.round((c.won_90d / c.leads_90d) * 100) : null,
    leads30d: c.leads_30d,
    leadsGrowth: c.leads_prev_30d ? Math.round(((c.leads_30d - c.leads_prev_30d) / c.leads_prev_30d) * 100) : null,
    hot: c.hot,
    warm: c.warm,
    unassigned: c.unassigned,
    stalled: flags.rows[0].stalled,
    medianReplyMinutes: response.rows[0].samples ? Math.round(Number(response.rows[0].median_mins)) : null,
    sources: sources.rows,
  };
}

export const crm = {
  name: 'AI CRM Manager',
  role: 'Closes won/lost deals, assigns owners, flags stalled deals & duplicates, tracks conversion',
  tasks: { crm_daily: crmDaily },
};
