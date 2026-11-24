import { query } from '../../config/db.js';
import { getSettings, activeOrganizations } from './settings.js';

/**
 * The AI company's engine: a task queue that every AI employee pulls from,
 * plus the CEO's clock. Runs from the scheduler every minute. Tasks run in
 * the background (at most MAX_PARALLEL at once), failed tasks retry with
 * back-off, and everything is recorded on the task row.
 */

const MAX_PARALLEL = 3;
const MAX_ATTEMPTS = 3;
let running = 0;

let registry = null;
async function agents() {
  if (!registry) registry = (await import('./agents/index.js')).AGENTS;
  return registry;
}

export async function createTask({ organizationId, agent, type, title, input = {}, priority = 5, clientId = null, createdBy = 'ceo', runAfter = null }) {
  const settings = await getSettings(organizationId);
  const { rows } = await query(
    `INSERT INTO agent_tasks (organization_id, agent, type, title, input, priority, client_id, created_by, dry_run, run_after)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, now())) RETURNING *`,
    [organizationId, agent, type, title.slice(0, 300), JSON.stringify(input), priority, clientId, createdBy, settings.dryRun, runAfter]
  );
  return rows[0];
}

/** Skip creating the same recurring task twice in one day. */
export async function taskExistsToday(organizationId, agent, type, clientId = null) {
  const { rows } = await query(
    `SELECT 1 FROM agent_tasks WHERE organization_id = $1 AND agent = $2 AND type = $3
       AND ($4::uuid IS NULL OR client_id = $4)
       AND created_at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' LIMIT 1`,
    [organizationId, agent, type, clientId]
  );
  return rows.length > 0;
}

async function finish(task, fields) {
  const keys = Object.keys(fields);
  await query(
    `UPDATE agent_tasks SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}, finished_at = now() WHERE id = $1`,
    [task.id, ...keys.map((k) => (fields[k] !== null && typeof fields[k] === 'object' ? JSON.stringify(fields[k]) : fields[k]))]
  );
}

/** Runs one task through its agent. */
export async function runTask(task) {
  const all = await agents();
  const agent = all[task.agent];
  const handler = agent?.tasks?.[task.type];
  if (!handler) return finish(task, { status: 'failed', error: `No agent handles ${task.agent}/${task.type}` });
  // Settings → Automations: this agent job is switched off.
  const { isAgentTaskOn } = await import('../automationSwitches.service.js');
  if (!(await isAgentTaskOn(task.organization_id, task.agent, task.type))) {
    return finish(task, { status: 'skipped', summary: 'Switched off in Settings → Automations.', error: null });
  }
  const settings = await getSettings(task.organization_id);
  const ctx = { task, organizationId: task.organization_id, settings, limits: settings.limits, dryRun: task.dry_run || settings.dryRun };
  try {
    const result = (await handler(task.input || {}, ctx)) || {};
    await finish(task, {
      status: result.waitingApproval ? 'waiting_approval' : result.skipped ? 'skipped' : 'done',
      output: result.output || null,
      summary: String(result.summary || 'Done').slice(0, 2000),
      error: null,
    });
  } catch (err) {
    const attempts = (task.attempts || 0) + 1;
    console.error(`[ai-company] ${task.agent}/${task.type} failed (attempt ${attempts}):`, err.message);
    if (attempts < MAX_ATTEMPTS) {
      // Back off and try again later.
      await query(`UPDATE agent_tasks SET status = 'queued', attempts = $2, error = $3, run_after = now() + ($4 || ' minutes')::interval WHERE id = $1`, [
        task.id,
        attempts,
        err.message.slice(0, 2000),
        String(10 * attempts),
      ]);
    } else {
      await finish(task, { status: 'failed', attempts, error: err.message.slice(0, 2000), summary: `Failed: ${err.message.slice(0, 300)}` });
      const { recordAppError } = await import('../appErrors.service.js');
      recordAppError({ source: 'job', message: `AI ${task.agent} could not ${task.type}: ${err.message}`, stack: err.stack, context: { job: `ai-company/${task.agent}/${task.type}` } });
    }
  }
}

/** Claims due tasks and runs them in the background. */
async function processQueue() {
  const free = MAX_PARALLEL - running;
  if (free <= 0) return 0;
  const { rows } = await query(
    `UPDATE agent_tasks t SET status = 'running', started_at = now()
     WHERE t.id IN (
       SELECT a.id FROM agent_tasks a
       WHERE a.status = 'queued' AND a.run_after <= now()
         AND COALESCE((SELECT s.enabled FROM ai_company_settings s WHERE s.organization_id = a.organization_id), true)
       ORDER BY a.priority, a.created_at LIMIT $1 FOR UPDATE OF a SKIP LOCKED
     ) RETURNING *`,
    [free]
  );
  for (const task of rows) {
    running++;
    runTask(task).finally(() => running--);
  }
  return rows.length;
}

function istNow() {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
      .formatToParts(new Date())
      .map((p) => [p.type, p.value])
  );
  return { hhmm: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`, weekday: parts.weekday };
}

/** The CEO's clock: morning plan, evening review, Monday weekly review. */
async function ceoClock() {
  const { hhmm, weekday } = istNow();
  for (const orgId of await activeOrganizations()) {
    const { limits } = await getSettings(orgId);
    const { isAgentTaskOn } = await import('../automationSwitches.service.js');
    if (hhmm >= limits.ceoDailyTime && (await isAgentTaskOn(orgId, 'ceo', 'daily_cycle')) && !(await taskExistsToday(orgId, 'ceo', 'daily_cycle'))) {
      await createTask({ organizationId: orgId, agent: 'ceo', type: 'daily_cycle', title: 'Morning planning: review the business and assign today’s work', priority: 1, createdBy: 'schedule' });
    }
    if (hhmm >= limits.ceoReviewTime && (await isAgentTaskOn(orgId, 'ceo', 'evening_review')) && !(await taskExistsToday(orgId, 'ceo', 'evening_review'))) {
      await createTask({ organizationId: orgId, agent: 'ceo', type: 'evening_review', title: 'Evening review: check today’s results', priority: 2, createdBy: 'schedule' });
    }
    if (weekday === 'Mon' && hhmm >= limits.ceoDailyTime && (await isAgentTaskOn(orgId, 'ceo', 'weekly_review')) && !(await taskExistsToday(orgId, 'ceo', 'weekly_review'))) {
      await createTask({ organizationId: orgId, agent: 'ceo', type: 'weekly_review', title: 'Weekly business review', priority: 2, createdBy: 'schedule' });
    }
    // Lead qualification runs all day, every 15 minutes (only when there's something to look at).
    const { rows: q } = await query(
      `SELECT 1 FROM agent_tasks WHERE organization_id = $1 AND agent = 'qualifier' AND type = 'qualify_leads'
         AND (status IN ('queued', 'running') OR created_at > now() - interval '15 minutes') LIMIT 1`,
      [orgId]
    );
    if (!q.length && (await isAgentTaskOn(orgId, 'qualifier', 'qualify_leads'))) {
      const { rows: due } = await query(
        `SELECT 1 FROM clients c WHERE c.organization_id = $1 AND c.deleted_at IS NULL AND c.status = 'lead' AND NOT c.qualification_override
           AND (c.qualified_at IS NULL OR c.requalify_after <= current_date OR c.updated_at > c.qualified_at + interval '1 minute'
                OR EXISTS (SELECT 1 FROM whatsapp_web_messages m JOIN whatsapp_web_chats ch ON ch.id = m.chat_id JOIN whatsapp_web_contacts ct ON ct.id = ch.contact_id
                           WHERE ct.client_id = c.id AND m.direction = 'inbound' AND m.created_at > c.qualified_at))
           AND NOT EXISTS (SELECT 1 FROM lead_prospects lp WHERE lp.client_id = c.id AND lp.status IN ('qualified', 'skipped'))
         LIMIT 1`,
        [orgId]
      );
      if (due.length) await createTask({ organizationId: orgId, agent: 'qualifier', type: 'qualify_leads', title: 'Qualify new and active leads', priority: 2, createdBy: 'schedule' });
    }
  }
}

/** Recovers tasks left "running" by a server restart. */
async function recoverStuck() {
  await query(`UPDATE agent_tasks SET status = 'queued', run_after = now() WHERE status = 'running' AND started_at < now() - interval '20 minutes'`);
}

export async function aiCompanyTick() {
  await recoverStuck();
  await ceoClock();
  const started = await processQueue();
  return started ? { started } : null;
}
