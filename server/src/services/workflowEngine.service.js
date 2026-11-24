import { query } from '../config/db.js';
import { notifyUser } from './notification.service.js';
import { sendEmail } from './email.service.js';

/**
 * Native workflow automation: trigger -> conditions -> ordered steps.
 *
 * - Event workflows run from fireAutomationEvent() (every business event
 *   already flows through there), scheduled ones from a once-a-minute job.
 * - Every run is persisted with its context and a per-step log, so a
 *   "wait 2 days" step just parks the run (status 'waiting', resume_at)
 *   and the scheduler resumes it — nothing is held in memory.
 * - Test runs are dry: each step reports exactly what it WOULD do (with
 *   variables filled in) and nothing is sent or written. AI steps still
 *   run so you can see the generated text.
 * - Workflow-made changes never re-fire events, so rules can't loop.
 */

// ---------- Catalog (also drives the builder UI and the AI drafter) ----------

export const TRIGGER_EVENTS = {
  'lead.created': { label: 'New lead / client added', vars: ['client.name', 'client.phone', 'client.email', 'client.source', 'client.city', 'client.status'] },
  'lead.updated': { label: 'Client status changed', vars: ['client.name', 'event.previousStatus', 'event.status'] },
  'deal.won': { label: 'Deal won', vars: ['deal.title', 'deal.value', 'client.name'] },
  'deal.lost': { label: 'Deal lost', vars: ['deal.title', 'deal.value', 'client.name'] },
  'invoice.created': { label: 'Invoice created', vars: ['invoice.invoice_number', 'invoice.total_amount', 'invoice.due_date', 'client.name'] },
  'payment.received': { label: 'Payment received', vars: ['invoice.invoice_number', 'invoice.total_amount', 'client.name'] },
  'invoice.cancelled': { label: 'Invoice cancelled', vars: ['invoice.invoice_number', 'client.name'] },
  'project.completed': { label: 'Project completed', vars: ['project.name', 'client.name'] },
  'task.created': { label: 'Task created', vars: ['task.title', 'task.priority', 'task.due_date', 'project.name'] },
  'task.completed': { label: 'Task completed', vars: ['task.title', 'project.name'] },
  'expense.created': { label: 'Expense added', vars: ['event.category', 'event.amount'] },
  'employee.created': { label: 'Employee added', vars: ['employee.name', 'employee.email', 'employee.phone'] },
  'leave.approved': { label: 'Leave approved', vars: ['employee.name', 'event.startDate', 'event.endDate'] },
  'attendance.created': { label: 'Employee checked in', vars: ['employee.name', 'event.workDate'] },
  'sales_call.completed': { label: 'AI sales call finished', vars: ['client.name', 'event.outcome', 'event.interestScore', 'event.summary', 'event.nextStep'] },
};

export const STEP_TYPES = {
  send_whatsapp: { label: 'Send WhatsApp message', fields: ['to (client | phone)', 'phone', 'message'] },
  notify: { label: 'Notify team (in-app)', fields: ['recipients (admins | client_owner | assignee | creator)', 'title', 'body', 'link'] },
  send_email: { label: 'Send email', fields: ['to (client | email address)', 'subject', 'body'] },
  create_task: { label: 'Create task', fields: ['title', 'description', 'priority (low|medium|high|urgent)', 'dueInDays', 'projectId (optional; defaults to the event project)'] },
  update_client: { label: 'Update client', fields: ['status (lead|active|paused|churned)', 'addTag'] },
  add_note: { label: 'Add note to client', fields: ['content'] },
  ai_generate: { label: 'AI: write text', fields: ['prompt'] },
  delay: { label: 'Wait', fields: ['amount', 'unit (minutes|hours|days)'] },
  filter: { label: 'Only continue if…', fields: ['conditions'] },
  webhook: { label: 'Call webhook (n8n, Zapier, any URL)', fields: ['url'] },
  send_call_link: { label: 'Send AI sales call link (WhatsApp)', fields: ['objective', 'message (use {{call.link}})'] },
};

export const CONDITION_OPS = ['equals', 'not_equals', 'contains', 'not_contains', 'greater_than', 'less_than', 'is_empty', 'is_not_empty'];

// ---------- Context ----------

async function one(sql, params) {
  const { rows } = await query(sql, params);
  return rows[0] || null;
}

/** Loads the records an event refers to, so steps can use {{client.name}} etc. */
export async function buildContext(eventType, data = {}) {
  const ctx = { event: { type: eventType, ...data }, now: new Date().toISOString() };
  if (data.invoiceId) ctx.invoice = await one('SELECT * FROM invoices WHERE id = $1', [data.invoiceId]);
  if (data.dealId) ctx.deal = await one('SELECT * FROM deals WHERE id = $1', [data.dealId]);
  if (data.taskId) ctx.task = await one('SELECT * FROM tasks WHERE id = $1', [data.taskId]);
  const projectId = data.projectId || ctx.task?.project_id || ctx.invoice?.project_id;
  if (projectId) ctx.project = await one('SELECT * FROM projects WHERE id = $1', [projectId]);
  const clientId = data.clientId || ctx.invoice?.client_id || ctx.deal?.client_id || ctx.project?.client_id;
  if (clientId) ctx.client = await one('SELECT * FROM clients WHERE id = $1', [clientId]);
  if (data.employeeId) {
    ctx.employee = await one(
      'SELECT e.*, u.organization_id FROM employees e LEFT JOIN users u ON u.id = e.user_id WHERE e.id = $1',
      [data.employeeId]
    );
  }
  if (data.assigneeId) ctx.assignee = await one('SELECT id, name, email FROM users WHERE id = $1', [data.assigneeId]);
  if (eventType === 'expense.created' && data.expenseId) {
    ctx.expense = await one(
      'SELECT x.*, u.organization_id FROM expenses x LEFT JOIN users u ON u.id = x.created_by WHERE x.id = $1',
      [data.expenseId]
    );
  }
  // Money values read naturally in messages.
  for (const key of ['invoice', 'deal']) {
    const rec = ctx[key];
    if (rec) for (const f of ['total_amount', 'value']) if (rec[f] != null) rec[`${f}_inr`] = `₹${Number(rec[f]).toLocaleString('en-IN')}`;
  }
  return ctx;
}

function resolveOrgId(ctx) {
  return (
    ctx.client?.organization_id ||
    ctx.invoice?.organization_id ||
    ctx.deal?.organization_id ||
    ctx.project?.organization_id ||
    ctx.task?.organization_id ||
    ctx.employee?.organization_id ||
    ctx.expense?.organization_id ||
    ctx.event?.organizationId ||
    null
  );
}

export function getPath(obj, path) {
  return String(path || '')
    .split('.')
    .reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
}

/** "Hi {{client.name}}" -> "Hi Ravi". Unknown variables become empty. */
export function render(template, ctx) {
  if (typeof template !== 'string') return template;
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, path) => {
    const v = getPath(ctx, path);
    if (v == null) return '';
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  });
}

export function evaluateConditions(conditions, ctx) {
  for (const c of Array.isArray(conditions) ? conditions : []) {
    if (!c?.field) continue;
    const actual = getPath(ctx, c.field);
    const a = actual == null ? '' : String(actual).toLowerCase();
    const b = render(String(c.value ?? ''), ctx).toLowerCase();
    const num = (x) => Number(String(x).replace(/[^\d.-]/g, ''));
    let ok;
    switch (c.op) {
      case 'equals': ok = a === b; break;
      case 'not_equals': ok = a !== b; break;
      case 'contains': ok = a.includes(b); break;
      case 'not_contains': ok = !a.includes(b); break;
      case 'greater_than': ok = num(actual) > num(b); break;
      case 'less_than': ok = num(actual) < num(b); break;
      case 'is_empty': ok = a === ''; break;
      case 'is_not_empty': ok = a !== ''; break;
      default: ok = true;
    }
    if (!ok) return { passed: false, failed: `${c.field} ${c.op.replace('_', ' ')} ${c.value ?? ''}`.trim() };
  }
  return { passed: true };
}

// ---------- Steps ----------

async function recipientsFor(kind, ctx, workflow) {
  const orgId = workflow.organization_id;
  if (kind === 'client_owner') return [ctx.client?.owner_id || ctx.deal?.owner_id].filter(Boolean);
  if (kind === 'assignee') return [ctx.task?.assignee_id || ctx.assignee?.id].filter(Boolean);
  if (kind === 'creator') return [workflow.created_by].filter(Boolean);
  const { rows } = await query(
    `SELECT id FROM users WHERE is_active = true AND role IN ('admin', 'owner', 'super_admin')
     AND ($1::uuid IS NULL OR organization_id = $1 OR role IN ('owner', 'super_admin'))`,
    [orgId]
  );
  return rows.map((r) => r.id);
}

const DELAY_MS = { minutes: 60e3, hours: 3600e3, days: 86400e3 };

/** Runs one step. Returns { output?, summary, wait? }. In dry mode nothing is sent or written. */
async function executeStep(step, ctx, workflow, { dry }) {
  const c = step.config || {};
  const r = (v) => render(v, ctx);

  switch (step.type) {
    case 'send_whatsapp': {
      const message = r(c.message);
      if (!message?.trim()) throw new Error('Message is empty.');
      const toPhone = c.to === 'phone' ? r(c.phone) : null;
      if (c.to !== 'phone' && !ctx.client) throw new Error('This trigger has no client to message.');
      const target = toPhone || `${ctx.client.name}${ctx.client.phone ? ` (${ctx.client.phone})` : ''}`;
      if (dry) return { output: message, summary: `Would WhatsApp ${target}: "${message}"` };
      const wa = await import('./whatsappWeb.service.js');
      if (toPhone) {
        const account = await wa.getAutomationDefaultAccount();
        await wa.sendMessageByPhone({ accountId: account.id, phone: toPhone, body: message, senderType: 'ai' });
      } else {
        const { chat, account } = await wa.getOrCreateChatForClient(ctx.client.id);
        await wa.sendMessage({ accountId: account.id, chatId: chat.id, body: message, senderType: 'ai' });
      }
      return { output: message, summary: `WhatsApp sent to ${target}` };
    }

    case 'notify': {
      const ids = await recipientsFor(c.recipients || 'admins', ctx, workflow);
      const title = r(c.title) || workflow.name;
      const body = r(c.body) || null;
      if (!ids.length) return { summary: `No ${c.recipients || 'admin'} to notify — skipped` };
      if (dry) return { summary: `Would notify ${ids.length} ${c.recipients || 'admin'}(s): "${title}"${body ? ` — ${body}` : ''}` };
      await Promise.all(ids.map((id) => notifyUser(id, { title, body, link: r(c.link) || null })));
      return { summary: `Notified ${ids.length} ${c.recipients || 'admin'}(s)` };
    }

    case 'send_email': {
      const to = c.to === 'client' || !c.to ? ctx.client?.email : r(c.to);
      if (!to) throw new Error('No email address to send to.');
      const subject = r(c.subject) || workflow.name;
      const text = r(c.body) || '';
      if (dry) return { summary: `Would email ${to}: "${subject}"` };
      const res = await sendEmail({ to, subject, text });
      if (!res.sent) throw new Error(`Email not sent: ${res.reason}`);
      return { summary: `Emailed ${to}` };
    }

    case 'create_task': {
      const projectId = c.projectId || ctx.project?.id;
      if (!projectId) throw new Error('No project to add the task to — pick one in the step, or use a project/task trigger.');
      const title = r(c.title);
      if (!title) throw new Error('Task title is empty.');
      const priority = ['low', 'medium', 'high', 'urgent'].includes(c.priority) ? c.priority : 'medium';
      const due = c.dueInDays ? new Date(Date.now() + Number(c.dueInDays) * 86400e3).toISOString().slice(0, 10) : null;
      if (dry) return { summary: `Would create ${priority} task "${title}"${due ? ` due ${due}` : ''}` };
      const project = await one('SELECT organization_id FROM projects WHERE id = $1', [projectId]);
      if (workflow.organization_id && project?.organization_id !== workflow.organization_id) throw new Error('Project not found.');
      const task = await one(
        `INSERT INTO tasks (project_id, title, description, priority, due_date, assignee_id, organization_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [projectId, title, r(c.description) || null, priority, due, c.assigneeId || null, project?.organization_id || null]
      );
      return { output: task.id, summary: `Created task "${title}"` };
    }

    case 'update_client': {
      if (!ctx.client) throw new Error('This trigger has no client.');
      const sets = [];
      const vals = [ctx.client.id];
      if (['lead', 'active', 'paused', 'churned'].includes(c.status)) sets.push(`status = $${vals.push(c.status)}`);
      if (c.addTag) sets.push(`tags = array_append(array_remove(tags, $${vals.push(r(c.addTag))}), $${vals.length})`);
      if (!sets.length) return { summary: 'Nothing to update' };
      const what = [c.status && `status → ${c.status}`, c.addTag && `tag "${r(c.addTag)}"`].filter(Boolean).join(', ');
      if (dry) return { summary: `Would update ${ctx.client.name}: ${what}` };
      await query(`UPDATE clients SET ${sets.join(', ')}, updated_at = now() WHERE id = $1`, vals);
      return { summary: `Updated ${ctx.client.name}: ${what}` };
    }

    case 'add_note': {
      if (!ctx.client) throw new Error('This trigger has no client.');
      const content = r(c.content);
      if (!content) throw new Error('Note is empty.');
      if (dry) return { summary: `Would add note to ${ctx.client.name}: "${content}"` };
      await query(`INSERT INTO client_activities (client_id, type, content) VALUES ($1, 'note', $2)`, [ctx.client.id, content]);
      return { summary: `Added note to ${ctx.client.name}` };
    }

    case 'ai_generate': {
      const prompt = r(c.prompt);
      if (!prompt) throw new Error('AI prompt is empty.');
      const { getAiProvider } = await import('../ai-engine/index.js');
      const { content } = await getAiProvider().chat({
        messages: [
          { role: 'system', content: 'You write short, natural business messages. Return only the text asked for — no preamble, no quotes, no markdown.' },
          { role: 'user', content: prompt },
        ],
      });
      const output = (content || '').trim();
      return { output, summary: `AI wrote: "${output.slice(0, 160)}${output.length > 160 ? '…' : ''}"` };
    }

    case 'delay': {
      const amount = Math.max(1, Number(c.amount) || 1);
      const unit = DELAY_MS[c.unit] ? c.unit : 'hours';
      if (dry) return { summary: `Would wait ${amount} ${unit}` };
      return { wait: new Date(Date.now() + amount * DELAY_MS[unit]), summary: `Waiting ${amount} ${unit}` };
    }

    case 'filter': {
      const res = evaluateConditions(c.conditions, ctx);
      return res.passed ? { summary: 'Conditions met — continuing' } : { stop: true, summary: `Stopped: ${res.failed}` };
    }

    case 'webhook': {
      const url = r(c.url);
      if (!/^https?:\/\//i.test(url || '')) throw new Error('Webhook URL must start with http(s)://');
      if (dry) return { summary: `Would POST the event to ${url}` };
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workflow: workflow.name, event: ctx.event, client: ctx.client, invoice: ctx.invoice, deal: ctx.deal, project: ctx.project, steps: ctx.steps }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`Webhook responded ${res.status}`);
      return { summary: `Webhook ${url} → ${res.status}` };
    }

    case 'send_call_link': {
      if (!ctx.client) throw new Error('This trigger has no client to call.');
      if (dry) {
        const preview = render(c.message || 'Hi {{client.name}}, tap to talk to us now: {{call.link}}', { ...ctx, call: { link: 'https://…/call/<link>' } });
        return { summary: `Would create an AI sales call link and WhatsApp it: "${preview}"` };
      }
      const { createSalesCall } = await import('./salesCaller.service.js');
      const { env } = await import('../config/env.js');
      const call = await createSalesCall({
        organizationId: ctx.client.organization_id,
        clientId: ctx.client.id,
        createdBy: workflow.created_by,
        mode: 'web_link',
        objective: r(c.objective) || null,
      });
      const link = (await import('./salesCaller.service.js')).callLinkFor(call.link_token);
      ctx.call = { link };
      const message = render(c.message || 'Hi {{client.name}}, tap to talk to us now: {{call.link}}', ctx);
      const wa = await import('./whatsappWeb.service.js');
      const { chat, account } = await wa.getOrCreateChatForClient(ctx.client.id);
      await wa.sendMessage({ accountId: account.id, chatId: chat.id, body: message, senderType: 'ai' });
      return { output: link, summary: `Sent AI call link to ${ctx.client.name}` };
    }

    default:
      throw new Error(`Unknown step type "${step.type}"`);
  }
}

// ---------- Runs ----------

async function saveRun(run) {
  await query(
    `UPDATE workflow_runs SET status = $2::varchar, context = $3, current_step = $4, resume_at = $5, log = $6, error = $7,
       finished_at = CASE WHEN $2::varchar IN ('completed', 'failed', 'skipped') THEN now() ELSE NULL END
     WHERE id = $1`,
    [run.id, run.status, JSON.stringify(run.context), run.current_step, run.resume_at, JSON.stringify(run.log), run.error]
  );
}

/** Executes steps from run.current_step until done, a wait, a stop, or a failure. */
async function continueRun(run, workflow) {
  const steps = Array.isArray(workflow.steps) ? workflow.steps : [];
  const dry = run.is_test;
  run.context.steps = run.context.steps || {};
  run.resume_at = null;

  while (run.current_step < steps.length) {
    const index = run.current_step;
    const step = steps[index];
    const label = STEP_TYPES[step.type]?.label || step.type;
    try {
      const result = await executeStep(step, run.context, workflow, { dry });
      // {{steps.2.output}} (1-based, as numbered in the builder) and {{last.output}}
      run.context.steps[index + 1] = { output: result.output ?? null };
      run.context.last = { output: result.output ?? null };
      run.log.push({ step: index + 1, type: step.type, label, status: result.stop ? 'stopped' : 'ok', message: result.summary, at: new Date().toISOString() });
      run.current_step = index + 1;
      if (result.stop) {
        run.status = 'completed';
        await saveRun(run);
        return run;
      }
      if (result.wait) {
        run.status = 'waiting';
        run.resume_at = result.wait.toISOString();
        await saveRun(run);
        return run;
      }
    } catch (err) {
      run.log.push({ step: index + 1, type: step.type, label, status: 'error', message: err.message, at: new Date().toISOString() });
      if (step.continueOnError) {
        run.current_step = index + 1;
        continue;
      }
      run.status = 'failed';
      run.error = `Step ${index + 1} (${label}): ${err.message}`;
      await saveRun(run);
      return run;
    }
  }
  run.status = 'completed';
  await saveRun(run);
  return run;
}

export async function startRun(workflow, ctx, { test = false } = {}) {
  const check = evaluateConditions(workflow.conditions, ctx);
  const { rows } = await query(
    `INSERT INTO workflow_runs (workflow_id, organization_id, status, is_test, trigger_data, context, log)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [
      workflow.id,
      workflow.organization_id,
      check.passed ? 'running' : 'skipped',
      test,
      JSON.stringify(ctx.event || {}),
      JSON.stringify(ctx),
      JSON.stringify(check.passed ? [] : [{ step: 0, label: 'Conditions', status: 'stopped', message: `Not run: ${check.failed}`, at: new Date().toISOString() }]),
    ]
  );
  const run = rows[0];
  if (!test) await query('UPDATE workflows SET run_count = run_count + 1, last_run_at = now() WHERE id = $1', [workflow.id]);
  if (!check.passed) {
    if (!test) return { ...run, finished_at: new Date().toISOString() };
    // A test still previews the steps, so you can see the messages even
    // when the sample record wouldn't match.
    run.log[0].message += ' (for this sample record — previewing the steps anyway)';
    run.status = 'running';
  }
  return continueRun(run, workflow);
}

/** Called for every business event (from automationEvents.service.js). */
export async function handleWorkflowEvent(eventType, data) {
  if (!TRIGGER_EVENTS[eventType]) return;
  const { rows: candidates } = await query(
    `SELECT * FROM workflows WHERE trigger_type = 'event' AND trigger_event = $1 AND is_active AND deleted_at IS NULL`,
    [eventType]
  );
  if (!candidates.length) return;
  const ctx = await buildContext(eventType, data);
  const orgId = resolveOrgId(ctx);
  for (const wf of candidates) {
    // An org's workflows only see that org's events.
    if (wf.organization_id && orgId && wf.organization_id !== orgId) continue;
    if (wf.organization_id && !orgId) continue;
    await startRun(wf, ctx).catch((err) => console.error(`[workflow] "${wf.name}" failed to start:`, err.message));
  }
}

/** Sample context for a test run: the org's latest matching record, so variables show real values. */
export async function buildSampleContext(workflow) {
  const orgId = workflow.organization_id;
  const latest = async (table) =>
    (await query(`SELECT id FROM ${table} WHERE deleted_at IS NULL ${orgId ? 'AND organization_id = $1' : ''} ORDER BY created_at DESC LIMIT 1`, orgId ? [orgId] : []))
      .rows[0]?.id;
  const ev = workflow.trigger_event || '';
  const data = {};
  if (ev.startsWith('invoice') || ev === 'payment.received') data.invoiceId = await latest('invoices');
  else if (ev.startsWith('deal')) data.dealId = await latest('deals');
  else if (ev.startsWith('task')) data.taskId = await latest('tasks');
  else if (ev.startsWith('project')) data.projectId = await latest('projects');
  else if (ev.startsWith('employee') || ev.startsWith('leave') || ev.startsWith('attendance')) {
    data.employeeId = (await query('SELECT id FROM employees WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 1')).rows[0]?.id;
  } else data.clientId = await latest('clients');
  if (ev === 'sales_call.completed') Object.assign(data, { outcome: 'interested', interestScore: 80, summary: 'Sample call summary', nextStep: 'Send the quotation' });
  if (ev === 'lead.updated') Object.assign(data, { previousStatus: 'lead', status: 'active' });
  const ctx = await buildContext(ev || 'manual', data);
  // Preview client-facing steps against a real client even when the
  // sample record (e.g. an internal invoice) has none attached.
  if (!ctx.client && !/^(employee|leave|attendance|expense)/.test(ev)) {
    const clientId = (await query(
      `SELECT id FROM clients WHERE deleted_at IS NULL ${orgId ? 'AND organization_id = $1' : ''} ORDER BY (phone IS NOT NULL) DESC, created_at DESC LIMIT 1`,
      orgId ? [orgId] : []
    )).rows[0]?.id;
    if (clientId) ctx.client = await one('SELECT * FROM clients WHERE id = $1', [clientId]);
  }
  if (workflow.trigger_type !== 'event') await addBusinessSnapshot(ctx, orgId);
  return ctx;
}

// ---------- Scheduler hooks ----------

/** {{business.snapshot}} — clients, projects, deals, unpaid invoices, open tasks — for scheduled reports. */
export async function addBusinessSnapshot(ctx, organizationId) {
  const { buildVoiceSnapshot } = await import('./voiceSnapshot.service.js');
  const snapshot = await buildVoiceSnapshot({ organizationId, role: organizationId ? 'admin' : 'super_admin' }).catch(() => '');
  ctx.business = { snapshot: snapshot.trim() };
}

const IST = 'Asia/Kolkata';
function istParts(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday);
  return { hhmm: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`, minute: parts.minute, weekday };
}

function isScheduleDue(schedule, now = new Date()) {
  if (!schedule) return false;
  const { hhmm, minute, weekday } = istParts(now);
  if (schedule.frequency === 'hourly') return minute === '00';
  if (hhmm !== (schedule.time || '09:00')) return false;
  if (schedule.frequency === 'weekly') return weekday === Number(schedule.weekday ?? 1);
  return true; // daily
}

/** Once a minute: resume waiting runs and start scheduled workflows that are due. */
export async function workflowTick() {
  let resumed = 0;
  let started = 0;
  const { rows: due } = await query(
    `UPDATE workflow_runs SET status = 'running' WHERE id IN (
       SELECT id FROM workflow_runs WHERE status = 'waiting' AND resume_at <= now() ORDER BY resume_at LIMIT 50 FOR UPDATE SKIP LOCKED
     ) RETURNING *`
  );
  for (const run of due) {
    const wf = await one('SELECT * FROM workflows WHERE id = $1', [run.workflow_id]);
    if (!wf || wf.deleted_at || !wf.is_active) {
      run.status = 'skipped';
      run.log.push({ step: run.current_step + 1, label: 'Resume', status: 'stopped', message: 'Workflow was turned off while waiting', at: new Date().toISOString() });
      await saveRun(run);
      continue;
    }
    // Records may have changed while waiting (e.g. the invoice got paid) —
    // reload them so later filters see the current state.
    const eventType = run.context?.event?.type;
    if (eventType && eventType !== 'schedule') {
      const fresh = await buildContext(eventType, run.trigger_data).catch(() => null);
      if (fresh) run.context = { ...run.context, ...fresh, steps: run.context.steps, last: run.context.last, call: run.context.call };
    }
    await continueRun(run, wf).catch((err) => console.error('[workflow] resume failed:', err.message));
    resumed++;
  }

  const { rows: scheduled } = await query(
    `SELECT * FROM workflows WHERE trigger_type = 'schedule' AND is_active AND deleted_at IS NULL
       AND (last_run_at IS NULL OR last_run_at < now() - interval '55 seconds')`
  );
  for (const wf of scheduled) {
    if (!isScheduleDue(wf.schedule)) continue;
    const ctx = await buildContext('schedule', { organizationId: wf.organization_id });
    await addBusinessSnapshot(ctx, wf.organization_id);
    await startRun(wf, ctx).catch((err) => console.error(`[workflow] scheduled "${wf.name}" failed:`, err.message));
    started++;
  }
  return resumed || started ? { resumed, started } : null;
}
