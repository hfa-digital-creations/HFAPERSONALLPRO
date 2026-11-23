import { query } from '../../config/db.js';
import { currentOrgId, orgClause } from '../toolContext.js';

// Create / edit / update tools for the AI assistant (chat + voice). There
// are deliberately NO delete tools here: deleting is manual-only, from the
// app's own pages (see tools/index.js#ASSISTANT_BLOCKED).
// Status changes fire the same automation events the REST controllers do,
// so workflows (Automation menu) still trigger on AI-made changes.

async function fire(eventType, data) {
  const { fireAutomationEvent } = await import('../../services/automationEvents.service.js');
  fireAutomationEvent(eventType, data).catch(() => {});
}

async function findOne(table, column, value, { extra = '', orgColumn = 'organization_id', label }) {
  const params = [`%${value}%`];
  const scope = orgClause(orgColumn, params);
  const { rows } = await query(
    `SELECT * FROM ${table} WHERE ${column} ILIKE $1 AND deleted_at IS NULL${scope}${extra} ORDER BY created_at DESC LIMIT 3`,
    params
  );
  if (!rows.length) throw new Error(`No ${label} matching "${value}".`);
  const exact = rows.find((r) => String(r[column]).toLowerCase() === String(value).toLowerCase());
  if (!exact && rows.length > 1) {
    throw new Error(`Several ${label}s match "${value}": ${rows.map((r) => r[column]).join(', ')}. Ask which one.`);
  }
  return exact || rows[0];
}

function setClause(fields) {
  const keys = Object.keys(fields).filter((k) => fields[k] !== undefined && fields[k] !== null && fields[k] !== '');
  return { keys, sql: keys.map((k, i) => `${k} = $${i + 2}`).join(', '), values: keys.map((k) => fields[k]) };
}

const ok = (content, navigate) => ({ content, meta: navigate ? { navigate } : undefined });

async function findMetaCampaign(name) {
  const { rows } = await query(
    `SELECT c.*, a.ad_account_id FROM meta_campaigns c JOIN meta_ad_accounts a ON a.id = c.ad_account_id
     WHERE c.name ILIKE $1 AND c.status <> 'ARCHIVED' ORDER BY c.created_time DESC NULLS LAST LIMIT 3`,
    [`%${name}%`]
  );
  if (!rows.length) throw new Error(`No Meta campaign matching "${name}".`);
  const exact = rows.find((r) => r.name.toLowerCase() === name.toLowerCase());
  if (!exact && rows.length > 1) throw new Error(`Several campaigns match: ${rows.map((r) => r.name).join(', ')}. Ask which one.`);
  return exact || rows[0];
}

/** @type {import('./types.js').ToolDefinition[]} */
export const crudTools = [
  // ---------- Clients ----------
  {
    name: 'create_client',
    module: 'crm',
    description: 'Add a new client / lead to the CRM.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        phone: { type: 'string' },
        email: { type: 'string' },
        company: { type: 'string' },
        city: { type: 'string' },
        source: { type: 'string', description: 'Where they came from, e.g. referral, instagram' },
        status: { type: 'string', enum: ['lead', 'active', 'paused', 'churned'] },
        notes: { type: 'string' },
      },
      required: ['name'],
    },
    handler: async (a, ctx) => {
      const { rows } = await query(
        `INSERT INTO clients (name, phone, email, company, city, source, status, notes, owner_id, organization_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [a.name, a.phone || null, a.email || null, a.company || null, a.city || null, a.source || 'assistant', a.status || 'lead', a.notes || null, ctx.userId, currentOrgId()]
      );
      const c = rows[0];
      fire('lead.created', { clientId: c.id, name: c.name, email: c.email, phone: c.phone, source: c.source });
      return ok(`Added ${c.name} to the CRM as a ${c.status}.`, '/crm');
    },
  },
  {
    name: 'update_client',
    module: 'crm',
    description: "Edit a client's details or status (lead/active/paused/churned): phone, email, company, city, budget, requirement, notes, or rename them.",
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        clientName: { type: 'string', description: 'Current name of the client' },
        newName: { type: 'string' },
        status: { type: 'string', enum: ['lead', 'active', 'paused', 'churned'] },
        phone: { type: 'string' },
        email: { type: 'string' },
        company: { type: 'string' },
        city: { type: 'string' },
        budget: { type: 'string' },
        requirementDetails: { type: 'string' },
        notes: { type: 'string' },
      },
      required: ['clientName'],
    },
    handler: async (a) => {
      const c = await findOne('clients', 'name', a.clientName, { label: 'client' });
      const s = setClause({ name: a.newName, status: a.status, phone: a.phone, email: a.email, company: a.company, city: a.city, budget: a.budget, requirement_details: a.requirementDetails, notes: a.notes });
      if (!s.keys.length) return ok('Tell me what to change.');
      await query(`UPDATE clients SET ${s.sql}, updated_at = now() WHERE id = $1`, [c.id, ...s.values]);
      if (a.status && a.status !== c.status) fire('lead.updated', { clientId: c.id, name: a.newName || c.name, previousStatus: c.status, status: a.status });
      return ok(`Updated ${a.newName || c.name}: ${s.keys.join(', ').replace(/_/g, ' ')}.`, '/crm');
    },
  },
  {
    name: 'add_client_note',
    module: 'crm',
    description: "Add a note / activity to a client's CRM history (e.g. what was discussed on a call).",
    destructive: false,
    parameters: {
      type: 'object',
      properties: { clientName: { type: 'string' }, note: { type: 'string' } },
      required: ['clientName', 'note'],
    },
    handler: async (a, ctx) => {
      const c = await findOne('clients', 'name', a.clientName, { label: 'client' });
      await query(`INSERT INTO client_activities (client_id, type, content, created_by) VALUES ($1, 'note', $2, $3)`, [c.id, a.note, ctx.userId]);
      return ok(`Added the note to ${c.name}.`);
    },
  },

  // ---------- Tasks & projects ----------
  {
    name: 'update_task',
    module: 'projects',
    description: 'Edit a task: status (todo/in_progress/review/done), priority, due date, assignee, or rename it. Use "done" to mark it complete.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Current task title (or part of it)' },
        projectName: { type: 'string', description: 'Project it belongs to, if known' },
        newTitle: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'in_progress', 'review', 'done'] },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
        assigneeName: { type: 'string', description: 'Team member to assign it to' },
      },
      required: ['title'],
    },
    handler: async (a) => {
      const params = [`%${a.title}%`, `%${a.projectName || ''}%`];
      const scope = orgClause('p.organization_id', params);
      const { rows } = await query(
        `SELECT t.*, p.name AS project_name FROM tasks t JOIN projects p ON p.id = t.project_id
         WHERE t.title ILIKE $1 AND p.name ILIKE $2 AND t.deleted_at IS NULL${scope} ORDER BY t.created_at DESC LIMIT 3`,
        params
      );
      if (!rows.length) throw new Error(`No task matching "${a.title}".`);
      if (rows.length > 1 && !rows.some((r) => r.title.toLowerCase() === a.title.toLowerCase())) {
        throw new Error(`Several tasks match: ${rows.map((r) => `${r.title} (${r.project_name})`).join(', ')}. Ask which one.`);
      }
      const t = rows.find((r) => r.title.toLowerCase() === a.title.toLowerCase()) || rows[0];
      let assigneeId;
      if (a.assigneeName) {
        const u = await query(
          `SELECT id FROM users WHERE name ILIKE $1 AND is_active = true AND ($2::uuid IS NULL OR organization_id = $2) LIMIT 1`,
          [`%${a.assigneeName}%`, currentOrgId()]
        );
        if (!u.rows[0]) throw new Error(`No team member called "${a.assigneeName}".`);
        assigneeId = u.rows[0].id;
      }
      const s = setClause({ title: a.newTitle, status: a.status, priority: a.priority, due_date: a.dueDate, assignee_id: assigneeId });
      if (!s.keys.length) return ok('Tell me what to change on the task.');
      await query(`UPDATE tasks SET ${s.sql}, updated_at = now() WHERE id = $1`, [t.id, ...s.values]);
      if (a.status === 'done' && t.status !== 'done') fire('task.completed', { taskId: t.id, projectId: t.project_id, title: t.title, assigneeId: assigneeId || t.assignee_id });
      return ok(`Updated "${a.newTitle || t.title}" in ${t.project_name}: ${s.keys.join(', ').replace(/_id|_/g, ' ').trim()}.`, `/projects/${t.project_id}`);
    },
  },
  {
    name: 'update_project',
    module: 'projects',
    description: 'Edit a project: status (planning/active/on_hold/completed/cancelled), due date, budget, description, or rename it.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        projectName: { type: 'string' },
        newName: { type: 'string' },
        status: { type: 'string', enum: ['planning', 'active', 'on_hold', 'completed', 'cancelled'] },
        dueDate: { type: 'string', description: 'YYYY-MM-DD' },
        budget: { type: 'number' },
        description: { type: 'string' },
      },
      required: ['projectName'],
    },
    handler: async (a) => {
      const p = await findOne('projects', 'name', a.projectName, { label: 'project' });
      const s = setClause({ name: a.newName, status: a.status, due_date: a.dueDate, budget: a.budget, description: a.description });
      if (!s.keys.length) return ok('Tell me what to change on the project.');
      await query(`UPDATE projects SET ${s.sql}, updated_at = now() WHERE id = $1`, [p.id, ...s.values]);
      if (a.status === 'completed' && p.status !== 'completed') fire('project.completed', { projectId: p.id, name: p.name, clientId: p.client_id });
      return ok(`Updated ${a.newName || p.name}: ${s.keys.join(', ').replace(/_/g, ' ')}.`, `/projects/${p.id}`);
    },
  },

  // ---------- Deals ----------
  {
    name: 'update_deal',
    module: 'crm',
    description: 'Edit a deal: move it to a pipeline stage (by stage name, e.g. "Proposal", "Won", "Lost"), change its value, or rename it.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        dealTitle: { type: 'string' },
        stageName: { type: 'string' },
        value: { type: 'number', description: 'Deal value in rupees' },
        newTitle: { type: 'string' },
      },
      required: ['dealTitle'],
    },
    handler: async (a) => {
      const d = await findOne('deals', 'title', a.dealTitle, { label: 'deal' });
      let stage = null;
      if (a.stageName) {
        const { rows } = await query(`SELECT * FROM pipeline_stages WHERE pipeline_id = $1 AND name ILIKE $2 ORDER BY sort_order LIMIT 1`, [d.pipeline_id, `%${a.stageName}%`]);
        if (!rows[0]) {
          const all = await query('SELECT name FROM pipeline_stages WHERE pipeline_id = $1 ORDER BY sort_order', [d.pipeline_id]);
          throw new Error(`No stage "${a.stageName}". Stages: ${all.rows.map((r) => r.name).join(', ')}.`);
        }
        stage = rows[0];
      }
      const s = setClause({ stage_id: stage?.id, value: a.value, title: a.newTitle });
      if (!s.keys.length) return ok('Tell me what to change on the deal.');
      await query(`UPDATE deals SET ${s.sql}, updated_at = now() WHERE id = $1`, [d.id, ...s.values]);
      if (stage && stage.id !== d.stage_id) {
        if (stage.is_won) fire('deal.won', { dealId: d.id, title: d.title, clientId: d.client_id, value: a.value ?? d.value });
        else if (stage.is_lost) fire('deal.lost', { dealId: d.id, title: d.title, clientId: d.client_id, value: a.value ?? d.value });
      }
      return ok(`Updated "${a.newTitle || d.title}"${stage ? ` → ${stage.name}` : ''}${a.value != null ? ` · ₹${Number(a.value).toLocaleString('en-IN')}` : ''}.`, '/crm?tab=deals');
    },
  },

  // ---------- Support ----------
  {
    name: 'create_support_ticket',
    module: 'support',
    description: 'Open a support ticket (optionally for a client).',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string' },
        description: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
        clientName: { type: 'string' },
      },
      required: ['subject'],
    },
    handler: async (a, ctx) => {
      const client = a.clientName ? await findOne('clients', 'name', a.clientName, { label: 'client' }) : null;
      await query(
        `INSERT INTO support_tickets (client_id, subject, description, status, priority, created_by, category) VALUES ($1, $2, $3, 'open', $4, $5, 'general')`,
        [client?.id || null, a.subject, a.description || null, a.priority || 'medium', ctx.userId]
      );
      return ok(`Opened a ${a.priority || 'medium'}-priority ticket "${a.subject}"${client ? ` for ${client.name}` : ''}.`, '/support');
    },
  },
  {
    name: 'update_support_ticket',
    module: 'support',
    description: 'Update a support ticket: status (open/in_progress/resolved/closed) or priority.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        subject: { type: 'string', description: 'Ticket subject (or part of it)' },
        status: { type: 'string', enum: ['open', 'in_progress', 'resolved', 'closed'] },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
      },
      required: ['subject'],
    },
    handler: async (a) => {
      const params = [`%${a.subject}%`];
      const scope = orgClause('c.organization_id', params);
      const { rows } = await query(
        `SELECT t.* FROM support_tickets t LEFT JOIN clients c ON c.id = t.client_id
         WHERE t.subject ILIKE $1 AND t.deleted_at IS NULL${scope} ORDER BY t.created_at DESC LIMIT 1`,
        params
      );
      const t = rows[0];
      if (!t) throw new Error(`No ticket matching "${a.subject}".`);
      const s = setClause({ status: a.status, priority: a.priority });
      if (!s.keys.length) return ok('Tell me what to change on the ticket.');
      await query(
        `UPDATE support_tickets SET ${s.sql}, updated_at = now()${a.status === 'resolved' ? ', resolved_at = now()' : ''} WHERE id = $1`,
        [t.id, ...s.values]
      );
      return ok(`Updated ticket "${t.subject}": ${s.keys.join(', ')}.`, '/support');
    },
  },

  // ---------- Meta Ads (pause / activate / budget) ----------
  // Activating or changing a budget spends real money, so both go through
  // the confirmation gate (destructive: true = "ask first", not delete).
  {
    name: 'pause_meta_campaign',
    module: 'meta_ads',
    description: 'Pause a running Meta (Facebook/Instagram) ad campaign by name. Pausing stops spend immediately.',
    destructive: false,
    parameters: { type: 'object', properties: { campaignName: { type: 'string' } }, required: ['campaignName'] },
    handler: async (a) => {
      const c = await findMetaCampaign(a.campaignName);
      const { setStatus } = await import('../../services/metaManage.service.js');
      await setStatus(c.ad_account_id, c.campaign_id, 'PAUSED');
      return ok(`Paused "${c.name}".`, '/crm?tab=meta&sub=manage');
    },
  },
  {
    name: 'activate_meta_campaign',
    module: 'meta_ads',
    description: 'Turn on (activate) a paused Meta ad campaign by name — it starts spending its budget.',
    destructive: true,
    parameters: { type: 'object', properties: { campaignName: { type: 'string' } }, required: ['campaignName'] },
    summarize: async (a) => {
      const c = await findMetaCampaign(a.campaignName);
      return `Activate the Meta campaign "${c.name}" — it will start spending${c.daily_budget ? ` up to ₹${(Number(c.daily_budget) / 100).toLocaleString('en-IN')}/day` : ''}`;
    },
    handler: async (a) => {
      const c = await findMetaCampaign(a.campaignName);
      const { setStatus } = await import('../../services/metaManage.service.js');
      await setStatus(c.ad_account_id, c.campaign_id, 'ACTIVE');
      return ok(`"${c.name}" is now active.`, '/crm?tab=meta&sub=manage');
    },
  },
  {
    name: 'set_meta_campaign_budget',
    module: 'meta_ads',
    description: "Change a Meta campaign's daily budget (in rupees), by campaign name.",
    destructive: true,
    parameters: {
      type: 'object',
      properties: { campaignName: { type: 'string' }, dailyBudget: { type: 'number', description: 'New daily budget in rupees' } },
      required: ['campaignName', 'dailyBudget'],
    },
    summarize: async (a) => {
      const c = await findMetaCampaign(a.campaignName);
      return `Set the daily budget of "${c.name}" to ₹${Number(a.dailyBudget).toLocaleString('en-IN')}`;
    },
    handler: async (a) => {
      const c = await findMetaCampaign(a.campaignName);
      const { setBudget } = await import('../../services/metaManage.service.js');
      // Budget lives on the campaign (CBO) or on its first ad set.
      let target = c.daily_budget ? c.campaign_id : null;
      if (!target) {
        const { rows } = await query('SELECT ad_set_id FROM meta_ad_sets WHERE campaign_id = $1 ORDER BY created_time LIMIT 1', [c.id]);
        target = rows[0]?.ad_set_id;
      }
      if (!target) throw new Error('This campaign has no daily budget to change.');
      await setBudget(c.ad_account_id, target, { daily: a.dailyBudget });
      return ok(`Daily budget of "${c.name}" is now ₹${Number(a.dailyBudget).toLocaleString('en-IN')}.`, '/crm?tab=meta&sub=manage');
    },
  },

  // ---------- Marketing ----------
  {
    name: 'create_social_post',
    module: 'marketing',
    description: 'Write a social media post (hook, caption, hashtags) with AI and optionally schedule it on the content calendar.',
    destructive: false,
    parameters: {
      type: 'object',
      properties: {
        topic: { type: 'string' },
        platform: { type: 'string', enum: ['instagram', 'facebook', 'linkedin', 'google', 'general'] },
        scheduledFor: { type: 'string', description: 'YYYY-MM-DD to put it on the calendar' },
        language: { type: 'string', description: 'e.g. Tamil, English, Tamil + English mix' },
      },
      required: ['topic'],
    },
    handler: async (a, ctx) => {
      const { generateContent } = await import('../../services/marketing.service.js');
      const item = await generateContent({
        topic: a.topic,
        platform: a.platform || 'instagram',
        createdBy: ctx.userId,
        organizationId: currentOrgId(),
        scheduledFor: /^\d{4}-\d{2}-\d{2}$/.test(a.scheduledFor || '') ? a.scheduledFor : null,
        language: a.language,
      });
      return ok(`Post ready${a.scheduledFor ? ` and scheduled for ${a.scheduledFor}` : ''}: "${item.hook}"`, a.scheduledFor ? '/marketing?tab=calendar' : '/marketing?tab=content');
    },
  },
];
