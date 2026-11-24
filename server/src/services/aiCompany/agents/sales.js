import { query } from '../../../config/db.js';
import { env } from '../../../config/env.js';
import { ai, whatsappClient, logClientActivity, orgName } from '../helpers.js';

/**
 * AI Sales Executive: follows up leads that have gone quiet. After a few
 * days a short WhatsApp follow-up; after a week, a link to a call with the
 * AI sales caller. Capped per client per day; every touch logged on the lead.
 */

async function staleLeads(orgId, days) {
  const { rows } = await query(
    `SELECT c.id, c.name, c.company, c.phone, c.city, c.requirement_details, c.ai_services_interested, c.budget, c.preferred_language,
            COALESCE((SELECT max(created_at) FROM client_activities a WHERE a.client_id = c.id), c.created_at) AS last_touch,
            EXISTS (SELECT 1 FROM sales_calls s WHERE s.client_id = c.id) AS had_call
     FROM clients c
     WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'lead' AND c.phone IS NOT NULL AND c.phone <> ''
       AND COALESCE(c.qualification_grade, 'warm') NOT IN ('cold', 'unfit')
       AND NOT EXISTS (SELECT 1 FROM lead_prospects lp WHERE lp.client_id = c.id AND lp.status IN ('qualified', 'skipped'))
       AND COALESCE((SELECT max(created_at) FROM client_activities a WHERE a.client_id = c.id), c.created_at) < now() - ($2 || ' days')::interval
     ORDER BY last_touch ASC LIMIT 25`,
    [orgId, String(days)]
  );
  return rows;
}

async function nurtureLeads(_input, ctx) {
  const { limits, organizationId } = ctx;
  const leads = await staleLeads(organizationId, limits.leadFollowUpAfterDays);
  if (!leads.length) return { summary: 'No quiet leads to follow up.', skipped: true };
  const company = await orgName(organizationId);
  const results = [];

  for (const lead of leads) {
    const daysQuiet = Math.floor((Date.now() - new Date(lead.last_touch).getTime()) / 86400e3);
    // A call link only works for the lead if the app is on a public address.
    const publicApp = (await import('../../salesCaller.service.js')).callLinkBase().isPublic;
    const offerCall = publicApp && daysQuiet >= limits.callLinkAfterDays && !lead.had_call;
    let callLink = null;
    if (offerCall && !ctx.dryRun) {
      const { createSalesCall } = await import('../../salesCaller.service.js');
      const call = await createSalesCall({ organizationId, clientId: lead.id, createdBy: null, mode: 'web_link', objective: 'Follow up a quiet lead and book a meeting' });
      callLink = (await import('../../salesCaller.service.js')).callLinkFor(call.link_token);
    } else if (offerCall) callLink = '[call link]';

    const text = await ai(
      `You are the sales executive at ${company}, a digital marketing agency in Salem, Tamil Nadu. Write ONE short, warm WhatsApp follow-up to a lead who has been quiet for ${daysQuiet} days.
LEAD: ${JSON.stringify({ name: lead.name, company: lead.company, city: lead.city, needs: lead.requirement_details || lead.ai_services_interested, budget: lead.budget })}
Language: ${lead.preferred_language === 'en' ? 'simple English' : 'Tanglish (Tamil in English letters) mixed with simple English'}.
Rules: 2-4 lines, friendly, no pressure, no fake offers or discounts, no invented facts. Ask one easy question that moves them forward.${callLink ? ` Invite them to a quick call with our AI assistant any time at this link: ${callLink}` : ''}
Return only the message text.`
    );
    const sent = await whatsappClient(ctx, lead.id, text);
    if (sent.sent) await logClientActivity(lead.id, `AI sales follow-up (WhatsApp)${callLink ? ' with call link' : ''}:\n${text}`);
    results.push({ lead: lead.name, daysQuiet, callLink: !!callLink, ...sent, text });
  }
  const sentCount = results.filter((r) => r.sent).length;
  const simulated = results.filter((r) => r.simulated).length;
  return {
    summary: ctx.dryRun ? `Dry run: drafted ${simulated} follow-up(s), nothing sent.` : `Followed up ${sentCount} of ${leads.length} quiet lead(s).`,
    output: { results },
  };
}

export const sales = {
  name: 'AI Sales Executive',
  role: 'Follows up leads on WhatsApp and books AI sales calls',
  tasks: { nurture_leads: nurtureLeads },
};
