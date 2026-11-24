import { query } from '../../../config/db.js';
import { env } from '../../../config/env.js';
import { ai, orgName, whatsappClient, logClientActivity, notifyOwners, whatsappOwner, ownerUserId } from '../helpers.js';

/**
 * AI Sales Qualification agent (BANT + fit). Every 15 minutes it looks at
 * new leads and leads with new messages, works out Budget / Authority /
 * Need / Timeline / Fit from everything we know (CRM fields, WhatsApp chat,
 * sales calls), grades them Hot / Warm / Cold / Unfit and routes them:
 *   hot  → AI sales-call link + deal in the pipeline + draft proposal + owner alert
 *   warm → AI Sales Executive keeps nurturing
 *   cold → one polite message, re-checked in 90 days
 *   unfit → closed, never messaged again
 * It doesn't run its own questionnaire while the WhatsApp AI is chatting —
 * the WhatsApp AI is told what's still missing (see qualificationGaps) —
 * and only asks a question itself when a lead has gone quiet.
 */

const GRADES = ['hot', 'warm', 'cold', 'unfit'];

async function leadsToQualify(orgId, limit = 15) {
  const { rows } = await query(
    `SELECT c.* FROM clients c
     WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'lead' AND NOT c.qualification_override
       AND (c.qualified_at IS NULL
            OR (c.requalify_after IS NOT NULL AND c.requalify_after <= current_date)
            OR EXISTS (SELECT 1 FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id
                       WHERE ct.client_id = c.id AND m.direction = 'inbound' AND m.created_at > c.qualified_at)
            OR EXISTS (SELECT 1 FROM sales_calls s WHERE s.client_id = c.id AND s.ended_at > c.qualified_at)
            OR (c.updated_at > c.qualified_at + interval '1 minute'))
       AND NOT EXISTS (SELECT 1 FROM lead_prospects lp WHERE lp.client_id = c.id AND lp.status IN ('qualified', 'skipped'))
     ORDER BY c.qualified_at NULLS FIRST, c.created_at DESC LIMIT $2`,
    [orgId, limit]
  );
  return rows;
}

async function evidence(clientId) {
  const [msgs, calls, acts, prospect] = await Promise.all([
    query(
      `SELECT m.direction, m.body, m.created_at FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id
       WHERE ct.client_id = $1 AND m.body IS NOT NULL AND m.body <> '' ORDER BY m.created_at DESC LIMIT 30`,
      [clientId]
    ),
    query(`SELECT outcome, interest_score, summary, next_step FROM sales_calls WHERE client_id = $1 AND status = 'completed' ORDER BY created_at DESC LIMIT 3`, [clientId]),
    query(`SELECT content, created_at FROM client_activities WHERE client_id = $1 ORDER BY created_at DESC LIMIT 8`, [clientId]),
    query(`SELECT gaps, services, score, status FROM lead_prospects WHERE client_id = $1 LIMIT 1`, [clientId]),
  ]);
  const chat = msgs.rows.reverse();
  return {
    chat,
    calls: calls.rows,
    activities: acts.rows.map((a) => a.content.slice(0, 200)),
    prospect: prospect.rows[0] || null,
    lastInbound: chat.filter((m) => m.direction === 'inbound').at(-1)?.created_at || null,
    lastOutbound: chat.filter((m) => m.direction === 'outbound').at(-1)?.created_at || null,
  };
}

async function rateCardSummary() {
  const { rows } = await query(`SELECT sub_service, price, price_type FROM service_rate_cards WHERE is_active ORDER BY sort_order LIMIT 40`);
  return rows.map((r) => `${r.sub_service}: ₹${Number(r.price).toLocaleString('en-IN')}${r.price_type === 'monthly' ? '/month' : r.price_type === 'starting_at' ? '+' : ''}`).join('; ');
}

async function assess(lead, ev, limits, company, rates) {
  const facts = {
    name: lead.name, company: lead.company, city: lead.city, source: lead.source, budget: lead.budget,
    requirement: lead.requirement_details || lead.ai_summary, services: lead.ai_services_interested, notes: lead.notes?.slice(0, 400),
  };
  return ai(
    `You are the sales qualification specialist at ${company}, a digital marketing agency in Salem, Tamil Nadu.
Qualify this lead with BANT + fit, using ONLY the evidence below (never assume what isn't said).
OUR SERVICES & PRICES: ${rates}
MINIMUM BUDGET FOR A HOT LEAD: ₹${limits.qualMinBudget}/month (or a one-time project of similar value)
${limits.qualLearnings ? `LESSONS FROM PAST RESULTS: ${limits.qualLearnings}` : ''}
LEAD (CRM): ${JSON.stringify(facts)}
WHATSAPP CHAT (oldest first; inbound = the lead): ${JSON.stringify(ev.chat.map((m) => `${m.direction === 'inbound' ? 'LEAD' : 'US'}: ${String(m.body).slice(0, 300)}`))}
SALES CALLS: ${JSON.stringify(ev.calls)}
NOTES/ACTIVITY: ${JSON.stringify(ev.activities)}
${ev.prospect ? `FOUND BY OUR LEAD GEN AGENT: ${JSON.stringify(ev.prospect)}` : ''}

For each of budget, authority, need, timeline, fit: status "yes" | "no" | "unknown" and a short note quoting the evidence.
Grade:
- "hot": real need for a service we sell AND budget fits (≥ minimum) or clearly affordable AND they're the decision maker or close AND timeline is now/this month.
- "warm": genuine interest/need but budget, authority or timeline still unknown or later.
- "cold": low intent, "just checking", far-off timeline, or budget clearly below our minimum.
- "unfit": spam, job/internship seeker, vendor selling to us, wrong service entirely, abusive, or asked us to stop.
Never grade hot on assumptions. A brand-new lead with almost no information is "warm" with unknowns.
"nextQuestion": the ONE most useful missing question to ask next, in Tanglish + simple English, friendly (or null if nothing is missing / grade is unfit).
Return ONLY JSON: {"budget": {"status": "...", "note": "..."}, "authority": {...}, "need": {...}, "timeline": {...}, "fit": {...}, "score": 0-100, "grade": "hot|warm|cold|unfit", "reason": "one line", "estimatedMonthlyValue": number or null, "suggestedServices": ["sub_service names from our list"], "nextQuestion": "..." }`,
    { json: true }
  );
}

async function routeHot(ctx, lead, q, company) {
  const done = [];
  const organizationId = ctx.organizationId;
  // 1) Deal in the pipeline (once).
  const existing = await query(`SELECT id FROM deals WHERE client_id = $1 AND deleted_at IS NULL LIMIT 1`, [lead.id]);
  let dealId = existing.rows[0]?.id;
  if (!dealId) {
    const { rows: st } = await query(
      `SELECT p.id AS pipeline_id, s.id AS stage_id FROM pipelines p JOIN pipeline_stages s ON s.pipeline_id = p.id
       WHERE NOT s.is_won AND NOT s.is_lost ORDER BY p.is_default DESC, s.sort_order ASC LIMIT 1`
    );
    if (st[0]) {
      const value = Number(q.estimatedMonthlyValue) || Number(String(lead.budget || '').replace(/[^\d]/g, '')) || ctx.limits.qualMinBudget;
      const ins = await query(
        `INSERT INTO deals (organization_id, client_id, pipeline_id, stage_id, title, value, notes, owner_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [organizationId, lead.id, st[0].pipeline_id, st[0].stage_id, `${lead.company || lead.name} — ${(q.suggestedServices || []).slice(0, 2).join(' + ') || 'Marketing'}`.slice(0, 200), value, `AI qualified HOT: ${q.reason}`, await ownerUserId(organizationId)]
      );
      dealId = ins.rows[0].id;
      done.push('deal created');
    }
  }
  // 2) Draft proposal from the rate card (status draft — never sent by this agent).
  const hasProposal = await query(`SELECT 1 FROM proposals WHERE client_id = $1 AND deleted_at IS NULL LIMIT 1`, [lead.id]);
  if (!hasProposal.rows.length && q.suggestedServices?.length) {
    const { rows: cards } = await query(`SELECT sub_service, price, description FROM service_rate_cards WHERE is_active AND sub_service = ANY($1)`, [q.suggestedServices]);
    if (cards.length) {
      const { createProposalRecord } = await import('../../../controllers/proposals.controller.js');
      await createProposalRecord({
        clientId: lead.id,
        dealId,
        title: `Proposal for ${lead.company || lead.name}`,
        items: cards.map((c) => ({ description: c.sub_service, quantity: 1, unitPrice: Number(c.price) })),
        taxRate: 18,
        notes: 'Draft prepared by the AI Sales Qualification agent — review before sending.',
        createdBy: await ownerUserId(organizationId),
        source: 'ai_qualification',
        requirementNarrative: lead.requirement_details || null,
        budget: lead.budget || null,
      });
      done.push('draft proposal ready for review');
    }
  }
  // 3) AI sales-call link — NEVER sent by the AI itself: it asks the owner
  //    (Approval Inbox); approving sends it from the connected WhatsApp.
  const hadCall = await query(`SELECT 1 FROM sales_calls WHERE client_id = $1 LIMIT 1`, [lead.id]);
  if (ctx.limits.qualAutoCallLink && !hadCall.rows.length) {
    const { requestCallLinkApproval } = await import('../../salesCaller.service.js');
    const r = await requestCallLinkApproval({ organizationId, clientId: lead.id, reason: `Hot lead — ${q.reason}`, agent: 'qualifier', taskId: ctx.task?.id || null });
    if (r.requested) done.push('call link waiting for your approval');
  }
  // 4) Tell the owner now.
  const msg = `🔥 HOT lead: ${lead.name}${lead.company ? ` (${lead.company})` : ''} — ${q.reason}. ${done.join(', ')}.`;
  await notifyOwners(organizationId, 'Hot lead', msg, `/crm/${lead.id}`);
  await whatsappOwner(ctx, msg).catch(() => {});
  return done;
}

async function qualifyLeads(_input, ctx) {
  const { organizationId, limits, dryRun } = ctx;
  const leads = await leadsToQualify(organizationId);
  if (!leads.length) return { summary: 'No leads need qualifying.', skipped: true };
  const company = await orgName(organizationId);
  const rates = await rateCardSummary();
  const out = [];

  for (const lead of leads) {
    const ev = await evidence(lead.id);
    // One lead the AI can't grade right now (AI service busy) mustn't stop the
    // rest of the batch — it stays ungraded and is picked up next round.
    let q;
    try {
      q = await assess(lead, ev, limits, company, rates);
    } catch (err) {
      out.push({ lead: lead.name, grade: null, skipped: `not graded this round: ${err.message.slice(0, 80)}`, actions: [] });
      continue;
    }
    const grade = GRADES.includes(q.grade) ? q.grade : 'warm';
    const score = Math.max(0, Math.min(100, Math.round(Number(q.score) || 0)));
    const prev = lead.qualification_grade;
    const r = { lead: lead.name, grade, previous: prev, score, reason: q.reason, actions: [] };

    if (dryRun) {
      r.actions.push(`would save grade${q.nextQuestion ? `; next question: ${q.nextQuestion}` : ''}`);
      out.push(r);
      continue;
    }
    await query(
      `UPDATE clients SET qualification = $2, qualification_grade = $3, qualification_score = $4, qualification_reason = $5, qualified_at = now(),
              ai_lead_score = $4, requalify_after = $6 WHERE id = $1`,
      [lead.id, JSON.stringify({ budget: q.budget, authority: q.authority, need: q.need, timeline: q.timeline, fit: q.fit, nextQuestion: q.nextQuestion, suggestedServices: q.suggestedServices }), grade, score, String(q.reason || '').slice(0, 500), grade === 'cold' ? new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10) : null]
    );
    if (prev !== grade) await logClientActivity(lead.id, `AI qualification: ${grade.toUpperCase()} (${score}/100) — ${q.reason}`);

    // Route on a change of grade.
    if (grade === 'hot' && prev !== 'hot') r.actions.push(...(await routeHot(ctx, lead, q, company)));
    if (grade === 'cold' && prev !== 'cold' && ev.chat.length) {
      const s = await whatsappClient(ctx, lead.id, `Thanks for your time ${lead.name?.split(' ')[0] || ''} 🙏 Ippo plan illana parava illa — ungaluku eppo marketing help venumnalum inga message pannunga, naanga ready.`);
      if (s.sent) r.actions.push('polite close sent; re-check in 90 days');
    }
    if (grade === 'unfit' && prev !== 'unfit') r.actions.push('closed — no more AI messages');

    // Ask the next missing question ourselves only when the conversation is quiet
    // (the WhatsApp AI handles live chats, and it's told what's missing).
    const quietHours = (Date.now() - new Date(ev.lastOutbound || ev.lastInbound || lead.created_at).getTime()) / 3600e3;
    const leadWaitingOnUs = ev.lastInbound && (!ev.lastOutbound || new Date(ev.lastInbound) > new Date(ev.lastOutbound));
    if (q.nextQuestion && ['warm', 'hot'].includes(grade) && ev.chat.length && !leadWaitingOnUs && quietHours >= 24 && lead.qualification_attempts < limits.qualMaxAttempts) {
      const s = await whatsappClient(ctx, lead.id, q.nextQuestion);
      if (s.sent) {
        await query('UPDATE clients SET qualification_attempts = qualification_attempts + 1 WHERE id = $1', [lead.id]);
        r.actions.push(`asked: ${q.nextQuestion}`);
      }
    }
    out.push(r);
  }
  const counts = Object.fromEntries(GRADES.map((g) => [g, out.filter((o) => o.grade === g).length]));
  return {
    summary: `${dryRun ? 'Dry run: ' : ''}Qualified ${out.filter((o) => o.grade).length} lead(s): ${GRADES.filter((g) => counts[g]).map((g) => `${counts[g]} ${g}`).join(', ') || 'none'}${out.some((o) => o.skipped) ? `; ${out.filter((o) => o.skipped).length} left for next round (AI busy)` : ''}.`,
    output: { results: out },
  };
}

/** Weekly: compare grades with what actually closed and write lessons for next week. */
async function calibrate(_input, ctx) {
  const { rows } = await query(
    `SELECT c.qualification_grade AS grade, c.qualification_reason AS reason,
            CASE WHEN EXISTS (SELECT 1 FROM deals d JOIN pipeline_stages s ON s.id = d.stage_id WHERE d.client_id = c.id AND s.is_won) OR c.status = 'active' THEN 'won'
                 WHEN EXISTS (SELECT 1 FROM deals d JOIN pipeline_stages s ON s.id = d.stage_id WHERE d.client_id = c.id AND s.is_lost) THEN 'lost' ELSE 'open' END AS outcome
     FROM clients c WHERE c.organization_id = $1 AND c.qualified_at > now() - interval '60 days' AND c.qualification_grade IS NOT NULL`,
    [ctx.organizationId]
  );
  if (rows.filter((r) => r.outcome !== 'open').length < 3) return { summary: 'Not enough closed leads yet to learn from.', skipped: true };
  const lessons = await ai(
    `These are sales leads with the grade our AI gave them and what actually happened: ${JSON.stringify(rows.slice(0, 80))}
Write 3-5 short, concrete lessons to grade more accurately next time (e.g. "leads from Meta forms with no budget answer rarely close"). Plain text, one per line.`
  );
  if (!ctx.dryRun) {
    const { saveSettings } = await import('../settings.js');
    await saveSettings(ctx.organizationId, { limits: { qualLearnings: lessons.slice(0, 1500) } });
  }
  const hot = rows.filter((r) => r.grade === 'hot');
  return { summary: `Calibrated on ${rows.length} leads; hot leads won ${hot.filter((r) => r.outcome === 'won').length}/${hot.length}.`, output: { lessons } };
}

export const qualifier = {
  name: 'AI Sales Qualifier',
  role: 'Grades every lead Hot/Warm/Cold/Unfit (BANT), routes hot leads to calls, deals and proposals',
  tasks: { qualify_leads: qualifyLeads, calibrate_qualification: calibrate },
};

/** For the WhatsApp AI's context: what's still unknown about this lead. */
export async function qualificationGaps(clientId) {
  const { rows } = await query('SELECT qualification, qualification_grade FROM clients WHERE id = $1', [clientId]);
  const q = rows[0]?.qualification;
  if (!q) return '';
  const missing = ['budget', 'authority', 'need', 'timeline'].filter((k) => q[k]?.status === 'unknown');
  if (!missing.length) return '';
  const label = { budget: 'their monthly budget', authority: 'whether they are the decision maker', need: 'exactly which service they need', timeline: 'when they want to start' };
  return ` Still unknown for qualification (find out naturally, one at a time, never as a form): ${missing.map((m) => label[m]).join('; ')}.`;
}
