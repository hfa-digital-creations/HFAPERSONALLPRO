import { query } from '../../config/db.js';
import { createTask } from './runtime.js';
import { getSettings } from './settings.js';
import { ApiError } from '../../utils/apiError.js';

/** Read/act API for the AI Company page and the voice assistant. */

export async function overview(organizationId) {
  const { agentDirectory } = await import('./agents/index.js');
  const [stats, perAgent, brief, approvals, settings] = await Promise.all([
    query(
      `SELECT count(*) FILTER (WHERE status = 'done')::int AS done, count(*) FILTER (WHERE status = 'failed')::int AS failed,
              count(*) FILTER (WHERE status IN ('queued', 'running'))::int AS in_progress, count(*) FILTER (WHERE status = 'skipped')::int AS skipped
       FROM agent_tasks WHERE organization_id = $1 AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`,
      [organizationId]
    ),
    query(
      `SELECT DISTINCT ON (agent) agent, status, summary, title, finished_at, created_at FROM agent_tasks WHERE organization_id = $1 ORDER BY agent, created_at DESC`,
      [organizationId]
    ),
    query(`SELECT * FROM ceo_briefs WHERE organization_id = $1 ORDER BY created_at DESC LIMIT 1`, [organizationId]),
    query(`SELECT count(*)::int AS n FROM ai_approvals WHERE organization_id = $1 AND status = 'pending'`, [organizationId]),
    getSettings(organizationId),
  ]);
  const last = Object.fromEntries(perAgent.rows.map((r) => [r.agent, r]));
  return {
    agents: agentDirectory().map((a) => ({ ...a, lastTask: last[a.key] || null })),
    today: stats.rows[0],
    latestBrief: brief.rows[0] || null,
    pendingApprovals: approvals.rows[0].n,
    settings,
  };
}

export async function listTasks(organizationId, { status, agent, limit = 100 } = {}) {
  const { rows } = await query(
    `SELECT id, agent, type, title, summary, status, priority, attempts, error, dry_run, created_by, client_id, created_at, started_at, finished_at, run_after
     FROM agent_tasks WHERE organization_id = $1 AND ($2::text IS NULL OR status = $2) AND ($3::text IS NULL OR agent = $3)
     ORDER BY created_at DESC LIMIT $4`,
    [organizationId, status || null, agent || null, Math.min(Number(limit) || 100, 300)]
  );
  return rows;
}

export async function getTask(organizationId, id) {
  const { rows } = await query(`SELECT * FROM agent_tasks WHERE organization_id = $1 AND id = $2`, [organizationId, id]);
  return rows[0] || null;
}

export async function listBriefs(organizationId, limit = 30) {
  const { rows } = await query(`SELECT id, kind, brief, tasks_created, created_at FROM ceo_briefs WHERE organization_id = $1 ORDER BY created_at DESC LIMIT $2`, [
    organizationId,
    limit,
  ]);
  return rows;
}

export async function listApprovals(organizationId, status = 'pending', { withPreview = false } = {}) {
  const { rows } = await query(
    `SELECT a.*, u.name AS decided_by_name FROM ai_approvals a LEFT JOIN users u ON u.id = a.decided_by
     WHERE a.organization_id = $1 AND ($2::text IS NULL OR a.status = $2) ORDER BY a.created_at DESC LIMIT 100`,
    [organizationId, status || null]
  );
  if (!withPreview) return rows;
  for (const a of rows) a.preview = await approvalPreview(a).catch((err) => ({ error: err.message }));
  return rows;
}

/**
 * Exactly what approving will do — shown before the owner decides.
 * Returns { title, facts: [[label, value]], message?, steps?, conversation? }.
 */
async function approvalPreview(a) {
  const p = a.payload || {};
  if (a.kind === 'lead_outreach') {
    const { rows } = await query(`SELECT * FROM lead_prospects WHERE id = $1`, [p.prospectId]);
    const x = rows[0];
    if (!x) return { title: 'This prospect no longer exists.' };
    const account = await whatsappSender();
    return {
      title: `First WhatsApp message to ${x.business_name}`,
      facts: [
        ['Business', `${x.business_name} — ${x.category || ''}, ${x.city || ''}`],
        ['Sent to', x.phone ? `+91 ${x.phone}` : 'no phone number'],
        ['Sent from', account],
        ['Prospect score', `${x.score ?? '-'}/100`],
        ['What we found', x.gaps || '-'],
        ['Website / Instagram', [x.website, x.instagram].filter(Boolean).join(' · ') || 'none found'],
        ['Found via', x.source_url || 'web search'],
      ],
      message: x.outreach_text,
      editable: { prospectId: x.id },
    };
  }
  if (a.kind === 'call_link') {
    const { rows } = await query(`SELECT name, company, phone, city, source, qualification_grade, qualification_reason, budget FROM clients WHERE id = $1`, [p.clientId]);
    const c = rows[0];
    if (!c) return { title: 'This lead no longer exists.' };
    const { callLinkMessage, getSalesCallerSettings } = await import('../salesCaller.service.js');
    const settings = await getSalesCallerSettings(a.organization_id);
    const { rows: chat } = await query(
      `SELECT m.direction, m.body, m.created_at FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id
       WHERE ct.client_id = $1 AND m.body IS NOT NULL AND m.body <> '' ORDER BY m.created_at DESC LIMIT 6`,
      [p.clientId]
    );
    return {
      title: `AI sales-call link for ${c.name}`,
      facts: [
        ['Lead', `${c.name}${c.company && c.company !== c.name ? ` (${c.company})` : ''}${c.city ? `, ${c.city}` : ''}`],
        ['Sent to', c.phone || 'no phone number — cannot be sent'],
        ['Sent from', await whatsappSender()],
        ['Why now', p.objective || '-'],
        ['Grade', c.qualification_grade ? `${c.qualification_grade.toUpperCase()} — ${c.qualification_reason || ''}` : 'not graded yet'],
        ['Budget', c.budget || 'not known'],
        ['Call agent', settings.agent_name || 'AI agent'],
      ],
      message: callLinkMessage(String(c.name || '').split(' ')[0], settings.agent_name, '(a personal call link is created when you approve)'),
      conversation: chat.reverse().map((m) => ({ from: m.direction === 'inbound' ? 'Lead' : 'Us', text: m.body, at: m.created_at })),
    };
  }
  if (a.kind === 'automation_create') {
    const d = p.draft || {};
    const { TRIGGER_EVENTS, STEP_TYPES } = await import('../workflowEngine.service.js');
    const when =
      d.trigger_type === 'event'
        ? `When: ${TRIGGER_EVENTS[d.trigger_event]?.label || d.trigger_event}`
        : d.trigger_type === 'schedule'
          ? `Runs ${d.schedule?.frequency || ''}${d.schedule?.time ? ` at ${d.schedule.time}` : ''}`
          : 'Runs only when started by hand';
    return {
      title: `New automation: ${d.name || 'Untitled'}`,
      facts: [
        ['What it does', d.description || '-'],
        ['Trigger', when],
        ['Only if', (d.conditions || []).map((c) => `${c.field} ${c.op.replace(/_/g, ' ')} ${c.value ?? ''}`).join('; ') || 'always'],
        ['Turned on', 'immediately after you approve (you can switch it off any time)'],
      ],
      steps: (d.steps || []).map((st, i) => {
        const c = st.config || {};
        const detail = c.message || c.body || c.content || c.prompt || c.title || (st.type === 'delay' ? `${c.amount} ${c.unit}` : '') || '';
        // Who receives it — so an internal note can't silently go to a client.
        const to =
          st.type === 'send_whatsapp'
            ? c.to === 'phone'
              ? /^\+?\d[\d\s-]{8,}$/.test(String(c.phone || '').trim()) || /\{\{.+\}\}/.test(String(c.phone || ''))
                ? `To: ${c.phone}`
                : `To: "${c.phone || ''}" ⚠ not a valid phone number — this step would fail`
              : 'To: the CLIENT'
            : st.type === 'send_email'
              ? `To: ${c.to === 'client' || !c.to ? 'the CLIENT' : c.to}`
              : st.type === 'notify'
                ? `To: ${({ admins: 'admins', client_owner: "the client's owner", assignee: 'the assignee', creator: 'the creator' })[c.recipients] || c.recipients || 'admins'} (in-app)`
                : '';
        return { n: i + 1, label: `${STEP_TYPES[st.type]?.label || st.type}${to ? ` — ${to}` : ''}`, detail: String(detail).slice(0, 600) };
      }),
    };
  }
  if (a.kind === 'ads_budget') {
    const { rows } = await query(`SELECT c.name, a.name AS account FROM meta_ad_sets s JOIN meta_campaigns c ON c.id = s.campaign_id LEFT JOIN meta_ad_accounts a ON a.id = c.ad_account_id WHERE s.ad_set_id = $1`, [p.objectId]).catch(() => ({ rows: [] }));
    return {
      title: 'Raise a Meta ad budget',
      facts: [
        ['Campaign', rows[0]?.name || p.objectId],
        ['Ad account', rows[0]?.account || '-'],
        ['New daily budget', `₹${Number(p.daily).toLocaleString('en-IN')}`],
        ['Why', a.summary],
      ],
    };
  }
  if (a.kind === 'task') return { title: 'Start an AI job', facts: [['Job', `${p.agent} → ${p.type}`], ['Title', p.title || '-']] };
  return { title: a.summary };
}

async function whatsappSender() {
  try {
    const { getAutomationDefaultAccount } = await import('../whatsappWeb.service.js');
    const acc = await getAutomationDefaultAccount();
    return acc?.phone_number ? `your connected WhatsApp (+${acc.phone_number})` : 'your connected WhatsApp';
  } catch {
    return 'WhatsApp is not connected — it would fail';
  }
}

/** What approving each kind of request actually does. */
async function execute(approval) {
  const p = approval.payload || {};
  if (approval.kind === 'ads_budget') {
    const { setBudget } = await import('../metaManage.service.js');
    await setBudget(p.adAccountId, p.objectId, { daily: p.daily });
    return `Daily budget set to ₹${p.daily}.`;
  }
  if (approval.kind === 'call_link') {
    const { sendCallLinkToClient } = await import('../salesCaller.service.js');
    const r = await sendCallLinkToClient(approval.organization_id, p.clientId, { objective: p.objective || null });
    if (!r.sent) throw new ApiError(502, `Call link created but WhatsApp could not send it: ${r.error}`);
    return 'Call link sent on WhatsApp from your connected number.';
  }
  if (approval.kind === 'lead_outreach') {
    const { sendOutreach } = await import('./agents/leadGen.js');
    return sendOutreach(approval.organization_id, p.prospectId);
  }
  if (approval.kind === 'automation_create') {
    const { saveWorkflow } = await import('../../controllers/workflows.controller.js');
    const { ownerUserId } = await import('./helpers.js');
    const wf = await saveWorkflow(approval.organization_id, p.draft, await ownerUserId(approval.organization_id), true);
    return `Automation "${wf.name}" created and switched on.`;
  }
  if (approval.kind === 'task') {
    await createTask({ organizationId: approval.organization_id, ...p, createdBy: 'owner' });
    return 'Task queued.';
  }
  throw new Error(`Don't know how to carry out "${approval.kind}".`);
}

export async function decideApproval(organizationId, id, { approve, userId }) {
  const { rows } = await query(`SELECT * FROM ai_approvals WHERE id = $1 AND organization_id = $2`, [id, organizationId]);
  const a = rows[0];
  if (!a) throw new ApiError(404, 'Approval not found');
  if (a.status !== 'pending') throw new ApiError(409, `Already ${a.status}.`);
  let result = 'Rejected — nothing was done.';
  if (approve) result = await execute(a);
  await query(`UPDATE ai_approvals SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1`, [id, approve ? 'approved' : 'rejected', userId]);
  return { status: approve ? 'approved' : 'rejected', result };
}

/** Run the CEO (or one agent's task) now instead of waiting for the schedule. */
export async function runNow(organizationId, { agent = 'ceo', type = 'daily_cycle', input = {}, dryRun = null }) {
  const { AGENTS } = await import('./agents/index.js');
  if (!AGENTS[agent]?.tasks?.[type]) throw new ApiError(400, `Unknown task ${agent}/${type}`);
  const task = await createTask({ organizationId, agent, type, title: `${AGENTS[agent].name}: ${type.replace(/_/g, ' ')} (run now)`, input, priority: 0, createdBy: 'owner' });
  if (dryRun != null) await query(`UPDATE agent_tasks SET dry_run = $2 WHERE id = $1`, [task.id, !!dryRun]);
  return { ...task, dry_run: dryRun != null ? !!dryRun : task.dry_run };
}

export async function retryTask(organizationId, id) {
  const { rows } = await query(
    `UPDATE agent_tasks SET status = 'queued', attempts = 0, error = NULL, run_after = now() WHERE id = $1 AND organization_id = $2 AND status IN ('failed', 'skipped') RETURNING *`,
    [id, organizationId]
  );
  if (!rows[0]) throw new ApiError(409, 'Only a failed or skipped task can be retried.');
  return rows[0];
}

// ---------- Lead Gen + Qualification ----------

export async function listProspects(organizationId, { status } = {}) {
  const { rows } = await query(
    `SELECT p.id, p.business_name, p.category, p.city, p.website, p.instagram, p.phone, p.source_url, p.audit, p.gaps, p.services, p.score,
            p.status, p.client_id, p.outreach_text, p.public_token, p.contacted_at, p.created_at,
            (SELECT a.id FROM ai_approvals a WHERE a.kind = 'lead_outreach' AND a.status = 'pending' AND a.payload->>'prospectId' = p.id::text LIMIT 1) AS approval_id
     FROM lead_prospects p WHERE p.organization_id = $1 AND ($2::text IS NULL OR p.status = $2)
     ORDER BY p.created_at DESC, p.score DESC LIMIT 200`,
    [organizationId, status || null]
  );
  const { rows: stats } = await query(
    `SELECT count(*)::int AS total, count(*) FILTER (WHERE status <> 'skipped')::int AS qualified, count(*) FILTER (WHERE contacted_at IS NOT NULL)::int AS contacted,
            count(*) FILTER (WHERE status IN ('replied', 'converted'))::int AS replied, count(*) FILTER (WHERE created_at > now() - interval '1 day')::int AS today
     FROM lead_prospects WHERE organization_id = $1`,
    [organizationId]
  );
  return { prospects: rows, stats: stats[0] };
}

export async function setProspectStatus(organizationId, id, status) {
  if (!['skipped', 'qualified', 'do_not_contact'].includes(status)) throw new ApiError(400, 'Invalid status');
  const { rows } = await query(`UPDATE lead_prospects SET status = $3 WHERE id = $1 AND organization_id = $2 RETURNING *`, [id, organizationId, status]);
  if (!rows[0]) throw new ApiError(404, 'Prospect not found');
  if (status !== 'qualified') await query(`UPDATE ai_approvals SET status = 'rejected', decided_at = now() WHERE status = 'pending' AND kind = 'lead_outreach' AND payload->>'prospectId' = $1`, [id]);
  if (status === 'do_not_contact' && rows[0].phone)
    await query(`INSERT INTO do_not_contact (organization_id, phone, reason) VALUES ($1, $2, 'Marked by owner')`, [organizationId, rows[0].phone]);
  return rows[0];
}

export async function listQualification(organizationId) {
  const { rows } = await query(
    `SELECT c.id, c.name, c.company, c.phone, c.city, c.source, c.budget, c.qualification, c.qualification_grade AS grade, c.qualification_score AS score,
            c.qualification_reason AS reason, c.qualification_attempts AS attempts, c.qualification_override AS override, c.qualified_at, c.created_at
     FROM clients c WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'lead'
     ORDER BY CASE c.qualification_grade WHEN 'hot' THEN 0 WHEN 'warm' THEN 1 WHEN 'cold' THEN 2 WHEN 'unfit' THEN 3 ELSE 4 END, c.qualification_score DESC NULLS LAST, c.created_at DESC
     LIMIT 300`,
    [organizationId]
  );
  return rows;
}

/** Owner override: fixes the grade (the AI won't change it again). null = let the AI decide again. */
export async function overrideGrade(organizationId, clientId, grade, userName) {
  if (grade !== null && !['hot', 'warm', 'cold', 'unfit'].includes(grade)) throw new ApiError(400, 'Invalid grade');
  const { rows } = await query(
    `UPDATE clients SET qualification_grade = COALESCE($3, qualification_grade), qualification_override = ($3 IS NOT NULL),
            qualification_reason = CASE WHEN $3 IS NULL THEN qualification_reason ELSE 'Set by ' || $4 END, qualified_at = CASE WHEN $3 IS NULL THEN NULL ELSE now() END
     WHERE id = $1 AND organization_id = $2 RETURNING id, qualification_grade`,
    [clientId, organizationId, grade, userName || 'owner']
  );
  if (!rows[0]) throw new ApiError(404, 'Lead not found');
  return rows[0];
}

/** The owner edits a first message before approving it — this exact text is what gets sent. */
export async function updateProspectMessage(organizationId, id, text) {
  const body = String(text || '').trim();
  if (body.length < 10) throw new ApiError(400, 'The message is too short.');
  const { rows } = await query(
    `UPDATE lead_prospects SET outreach_text = $3 WHERE id = $1 AND organization_id = $2 AND contacted_at IS NULL RETURNING id, business_name, category, city, score`,
    [id, organizationId, body.slice(0, 2000)]
  );
  if (!rows[0]) throw new ApiError(409, 'This message was already sent (or the prospect is gone), so it can’t be changed.');
  const p = rows[0];
  await query(
    `UPDATE ai_approvals SET summary = $2 WHERE status = 'pending' AND kind = 'lead_outreach' AND payload->>'prospectId' = $1`,
    [id, `Send first WhatsApp to ${p.business_name} (${p.category}, ${p.city}, score ${p.score})? "${body.replace(/\s+/g, ' ').slice(0, 160)}…"`]
  );
  return { ok: true };
}
