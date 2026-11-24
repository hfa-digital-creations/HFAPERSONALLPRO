import { query } from '../../../config/db.js';
import { ai, notifyOwners, requestApproval, ownerUserId } from '../helpers.js';

/**
 * AI Automation agent (replaces hand-built n8n flows):
 *  - create_automation: plain words → a working automation, switched on.
 *  - automation_daily: keeps every automation healthy — closes runs stuck
 *    for a day, explains each failure in plain words, retries the ones that
 *    failed for a temporary reason, and pauses an automation that keeps
 *    failing (so it can't spam clients), telling the owner.
 *  - suggest_automations (weekly): looks at what actually happens in the
 *    business and proposes useful automations — into Approvals, nothing new
 *    runs without the owner's OK.
 */

const TRANSIENT = /timeout|timed out|fetch failed|ECONN|ETIMEDOUT|503|502|429|busy|high demand|temporar|rate limit|socket hang up/i;

export async function createAutomation(input, ctx) {
  const description = String(input.description || '').trim();
  if (description.length < 5) throw new Error('Describe what should happen, e.g. "when a lead comes from Meta, welcome them on WhatsApp and create a deal".');
  const { draftWorkflow, saveWorkflow } = await import('../../../controllers/workflows.controller.js');
  const draft = await draftWorkflow(description);
  if (ctx.dryRun) return { summary: `Dry run: would create "${draft.name}" (${draft.steps.length} steps).`, output: { draft } };
  const wf = await saveWorkflow(ctx.organizationId, draft, input.userId || (await ownerUserId(ctx.organizationId)), input.activate !== false);
  return {
    summary: `Created automation "${wf.name}" — ${draft.trigger_type === 'event' ? `runs on ${draft.trigger_event}` : draft.trigger_type === 'schedule' ? `runs ${draft.schedule?.frequency}` : 'run manually'}, ${draft.steps.length} step(s), ${wf.is_active ? 'ON' : 'off'}.`,
    output: { workflowId: wf.id, draft },
  };
}

async function automationDaily(_input, ctx) {
  const { organizationId, dryRun } = ctx;
  const did = { stuckClosed: 0, explained: [], retried: [], paused: [] };

  // 1) Runs "running" for over a day can never finish (e.g. their workflow was deleted).
  if (!dryRun) {
    const r = await query(
      `UPDATE workflow_runs SET status = 'failed', error = COALESCE(error, 'Stopped: stuck for over a day (closed by the AI Automation agent).'), finished_at = now()
       WHERE organization_id = $1 AND status = 'running' AND started_at < now() - interval '1 day' RETURNING id`,
      [organizationId]
    );
    did.stuckClosed = r.rowCount;
  }

  // 2) Failures in the last 24 hours.
  const { rows: failed } = await query(
    `SELECT r.id, r.workflow_id, r.error, r.context, r.trigger_data, w.name, w.is_active, w.steps
     FROM workflow_runs r JOIN workflows w ON w.id = r.workflow_id
     WHERE r.organization_id = $1 AND r.status = 'failed' AND NOT r.is_test AND r.started_at > now() - interval '24 hours' AND w.deleted_at IS NULL
     ORDER BY r.started_at DESC LIMIT 60`,
    [organizationId]
  );
  const byWorkflow = new Map();
  for (const f of failed) (byWorkflow.get(f.workflow_id) || byWorkflow.set(f.workflow_id, []).get(f.workflow_id)).push(f);

  for (const [wfId, runs] of byWorkflow) {
    const name = runs[0].name;
    // Pause an automation that keeps failing — it could be messaging clients wrongly.
    if (runs.length >= 5 && runs[0].is_active) {
      if (!dryRun) await query(`UPDATE workflows SET is_active = false, updated_at = now() WHERE id = $1`, [wfId]);
      did.paused.push(`${name} (${runs.length} failures)`);
    }
    // Retry the ones that failed for a temporary reason (once each).
    for (const r of runs.filter((x) => TRANSIENT.test(x.error || '')).slice(0, 5)) {
      if (dryRun || runs.length >= 5) continue;
      const { rows: wf } = await query(`SELECT * FROM workflows WHERE id = $1`, [wfId]);
      const { startRun } = await import('../../workflowEngine.service.js');
      await startRun(wf[0], r.context || {}).catch(() => {});
      await query(`UPDATE workflow_runs SET error = error || ' — retried by the AI Automation agent' WHERE id = $1`, [r.id]);
      did.retried.push(name);
    }
  }
  // Plain-language explanation of each distinct failure.
  const distinct = [...new Map(failed.map((f) => [`${f.name}|${f.error}`, f])).values()].slice(0, 8);
  if (distinct.length) {
    const out = await ai(
      `You look after a digital agency's business automations. Explain each failure in one short plain-English line for a non-technical owner, with the concrete fix.
${JSON.stringify(distinct.map((f) => ({ automation: f.name, error: f.error, steps: (f.steps || []).map((s) => s.type) })))}
Return ONLY JSON: [{"automation": "...", "explanation": "what went wrong + how to fix it"}]`,
      { json: true }
    ).catch(() => []);
    did.explained = Array.isArray(out) ? out.slice(0, 8) : [];
  }

  if (!dryRun && (did.paused.length || did.explained.length)) {
    await notifyOwners(
      organizationId,
      'Automation check',
      [did.paused.length && `Paused (kept failing): ${did.paused.join(', ')}`, ...did.explained.map((e) => `${e.automation}: ${e.explanation}`)].filter(Boolean).join('\n'),
      '/automation'
    );
  }
  const { rows: stats } = await query(
    `SELECT count(*) FILTER (WHERE status = 'completed')::int AS ok, count(*) FILTER (WHERE status = 'failed')::int AS failed, count(*) FILTER (WHERE status = 'waiting')::int AS waiting
     FROM workflow_runs WHERE organization_id = $1 AND NOT is_test AND started_at > now() - interval '24 hours'`,
    [organizationId]
  );
  return {
    summary: `${dryRun ? 'Dry run: ' : ''}Last 24h: ${stats[0].ok} run(s) OK, ${stats[0].failed} failed, ${stats[0].waiting} waiting${did.stuckClosed ? `; closed ${did.stuckClosed} stuck run(s)` : ''}${did.retried.length ? `; retried ${did.retried.length}` : ''}${did.paused.length ? `; paused ${did.paused.length} failing automation(s)` : ''}.`,
    output: did,
  };
}

async function suggestAutomations(_input, ctx) {
  const { organizationId, dryRun } = ctx;
  const [{ rows: events }, { rows: existing }] = await Promise.all([
    query(`SELECT event_type, count(*)::int AS n FROM automation_event_log WHERE fired_at > now() - interval '30 days' GROUP BY 1 ORDER BY n DESC LIMIT 15`),
    query(`SELECT name, trigger_type, trigger_event, is_active FROM workflows WHERE organization_id = $1 AND deleted_at IS NULL`, [organizationId]),
  ]);
  const { TRIGGER_EVENTS } = await import('../../workflowEngine.service.js');
  const ideas = await ai(
    `You design automations for a small digital marketing agency in Tamil Nadu (leads come from Meta ads, WhatsApp and an AI lead generator; work = social media, ads, websites, shoots; invoices; projects).
Events that happened in the last 30 days (count): ${JSON.stringify(events)}
Available triggers: ${Object.keys(TRIGGER_EVENTS).join(', ')} (plus daily/weekly schedules)
Automations that ALREADY exist (don't repeat them): ${JSON.stringify(existing)}
Note: AI agents already handle lead follow-ups, qualification, payment reminders, onboarding, content posting and reports — don't duplicate those.
Suggest the 3 most valuable NEW automations, each as one plain-language instruction a workflow builder can implement (trigger + what happens). Prefer ones tied to events that actually occur.
Return ONLY JSON: [{"title": "short name", "why": "1 line business reason", "instruction": "when X happens, do Y and Z"}]`,
    { json: true }
  );
  const list = (Array.isArray(ideas) ? ideas : []).slice(0, 3);
  const { draftWorkflow } = await import('../../../controllers/workflows.controller.js');
  const made = [];
  for (const idea of list) {
    try {
      const draft = await draftWorkflow(idea.instruction);
      if (!dryRun)
        await requestApproval(ctx, {
          kind: 'automation_create',
          summary: `New automation: "${draft.name}" — ${idea.why}`,
          payload: { draft },
        });
      made.push({ title: idea.title, why: idea.why, name: draft.name, steps: draft.steps.length });
    } catch (err) {
      made.push({ title: idea.title, error: err.message });
    }
  }
  return {
    summary: `${dryRun ? 'Dry run: ' : ''}${made.filter((m) => !m.error).length} automation idea(s) ${dryRun ? 'drafted' : 'waiting in Approvals'}: ${made.map((m) => m.title).join('; ')}.`,
    output: { suggestions: made },
  };
}

export const automation = {
  name: 'AI Automation Engineer',
  role: 'Builds automations from plain words, keeps them healthy, suggests new ones',
  tasks: { create_automation: createAutomation, automation_daily: automationDaily, suggest_automations: suggestAutomations },
};

/** Live view for the Automation page. */
export async function automationOverview(orgId) {
  const [{ rows: stats }, { rows: failing }, { rows: last }, { rows: pending }] = await Promise.all([
    query(
      `SELECT count(*) FILTER (WHERE status = 'completed')::int AS ok, count(*) FILTER (WHERE status = 'failed')::int AS failed,
              count(*) FILTER (WHERE status = 'waiting')::int AS waiting, count(*) FILTER (WHERE status = 'running')::int AS running,
              (SELECT count(*)::int FROM workflows WHERE organization_id = $1 AND deleted_at IS NULL AND is_active) AS active,
              (SELECT count(*)::int FROM workflows WHERE organization_id = $1 AND deleted_at IS NULL) AS total
       FROM workflow_runs WHERE organization_id = $1 AND NOT is_test AND started_at > now() - interval '7 days'`,
      [orgId]
    ),
    query(
      `SELECT w.name, count(*)::int AS failures, max(r.error) AS last_error FROM workflow_runs r JOIN workflows w ON w.id = r.workflow_id
       WHERE r.organization_id = $1 AND r.status = 'failed' AND NOT r.is_test AND r.started_at > now() - interval '7 days' AND w.deleted_at IS NULL
       GROUP BY w.name ORDER BY failures DESC LIMIT 5`,
      [orgId]
    ),
    query(`SELECT summary, output, finished_at FROM agent_tasks WHERE organization_id = $1 AND agent = 'automation' AND type = 'automation_daily' AND status = 'done' ORDER BY finished_at DESC LIMIT 1`, [orgId]),
    query(`SELECT id, summary, created_at FROM ai_approvals WHERE organization_id = $1 AND kind = 'automation_create' AND status = 'pending' ORDER BY created_at DESC`, [orgId]),
  ]);
  return { stats: stats[0], failing, lastCheck: last[0] || null, suggestions: pending };
}
