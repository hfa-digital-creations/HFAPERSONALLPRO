import { query } from '../config/db.js';
import { orgClause, currentOrgId } from './toolContext.js';
import { generateContent } from '../services/marketing.service.js';
import { createProposalRecord, convertProposalToInvoiceRecord } from '../controllers/proposals.controller.js';
import { createProposalFromDealRecord } from '../controllers/deals.controller.js';

/**
 * Pure business-logic bodies behind every CEO Agent action — extracted out
 * of actions.js (the regex router) so both the regex router (still the
 * stub-provider fallback, since stub has no tool-calling capability) and
 * the tool registry (server/src/ai-engine/tools/*.js, real Gemini
 * function-calling) call the exact same functions instead of forking
 * logic. Mirrors this project's existing createInvoiceRecord/
 * createProposalRecord extraction pattern (Phases 9–11).
 */

export async function findOrCreateClient(name, userId) {
  const p = [name];
  const existing = await query(`SELECT * FROM clients WHERE name ILIKE $1 AND deleted_at IS NULL${orgClause('organization_id', p)} LIMIT 1`, p);
  if (existing.rows[0]) return existing.rows[0];

  const { rows } = await query(
    `INSERT INTO clients (name, status, owner_id, organization_id) VALUES ($1, 'lead', $2, $3) RETURNING *`,
    [name, userId, currentOrgId()]
  );
  return rows[0];
}

export async function createQuotation(clientName, userId) {
  const client = await findOrCreateClient(clientName, userId);

  const proposal = await createProposalRecord({
    clientId: client.id,
    title: `Quotation for ${client.name}`,
    items: [{ description: 'Service / Consulting', quantity: 1, unitPrice: 0 }],
    taxRate: 0,
    notes: 'Draft quotation created via AI Assistant. Placeholder line items — edit pricing in Documents.',
    createdBy: userId,
  });

  return {
    content: `Done. Created a draft quotation for ${client.name} (PDF + DOCX generated). Open it under Documents to fill in real line items and pricing before sending.`,
    meta: { proposalId: proposal.id, clientId: client.id },
  };
}

export async function listPipelineSummary() {
  const p = [];
  const { rows } = await query(
    `SELECT d.title, d.value, s.name AS stage_name, s.probability_pct, s.is_won, s.is_lost
     FROM deals d JOIN pipeline_stages s ON s.id = d.stage_id
     WHERE d.deleted_at IS NULL${orgClause('d.organization_id', p)}
     ORDER BY d.created_at DESC`,
    p
  );
  const openDeals = rows.filter((r) => !r.is_won && !r.is_lost);
  if (openDeals.length === 0) return { content: 'No open deals in the pipeline right now.' };

  const totalValue = openDeals.reduce((sum, d) => sum + Number(d.value), 0);
  const weighted = openDeals.reduce((sum, d) => sum + Number(d.value) * (d.probability_pct / 100), 0);
  const lines = openDeals
    .slice(0, 10)
    .map((d) => `- ${d.title} — ${d.stage_name} (₹${Number(d.value).toLocaleString('en-IN')})`)
    .join('\n');

  return {
    content: `You have ${openDeals.length} open deal(s) worth ₹${totalValue.toLocaleString('en-IN')} total (₹${Math.round(
      weighted
    ).toLocaleString('en-IN')} weighted forecast):\n${lines}`,
    meta: { kind: 'deal_list', deals: openDeals.slice(0, 10) },
  };
}

export async function createDealAction(clientName, amountStr, userId) {
  const client = await findOrCreateClient(clientName, userId);
  const amount = Number(String(amountStr).replace(/,/g, ''));

  const { rows: pipelineRows } = await query('SELECT * FROM pipelines WHERE is_default = true LIMIT 1');
  const pipeline = pipelineRows[0];
  if (!pipeline) {
    return { content: 'No sales pipeline is configured yet — set one up under CRM > Deals first.' };
  }
  const { rows: stageRows } = await query(
    'SELECT * FROM pipeline_stages WHERE pipeline_id = $1 ORDER BY sort_order ASC LIMIT 1',
    [pipeline.id]
  );
  const firstStage = stageRows[0];

  const { rows } = await query(
    `INSERT INTO deals (client_id, pipeline_id, stage_id, title, value, owner_id, organization_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [client.id, pipeline.id, firstStage.id, `Deal with ${client.name}`, amount, userId, client.organization_id]
  );
  const deal = rows[0];

  return {
    content: `Done. Added a ₹${amount.toLocaleString('en-IN')} deal for ${client.name} in "${firstStage.name}". Open CRM > Deals to move it along the pipeline.`,
    meta: { dealId: deal.id },
  };
}

export async function convertQuotationToInvoiceAction(clientName, userId) {
  const params = [`%${clientName}%`];
  const { rows } = await query(
    `SELECT p.* FROM proposals p JOIN clients c ON c.id = p.client_id
     WHERE c.name ILIKE $1 AND p.status IN ('draft', 'sent') AND p.deleted_at IS NULL${orgClause('c.organization_id', params)}
     ORDER BY p.created_at DESC LIMIT 1`,
    params
  );
  const proposal = rows[0];
  if (!proposal) {
    return { content: `I couldn't find a pending quotation for ${clientName}. Check Documents to confirm the client name and status.` };
  }

  const { invoice } = await convertProposalToInvoiceRecord(proposal.id, userId);
  return {
    content: `Done. Converted the quotation for ${clientName} into invoice ${invoice.invoice_number} (₹${Number(
      invoice.total_amount
    ).toLocaleString('en-IN')}, due ${new Date(invoice.due_date).toLocaleDateString('en-IN')}).`,
    meta: { invoiceId: invoice.id },
  };
}

export async function dealToProposalAction(dealTitle, userId) {
  const params = [`%${dealTitle}%`];
  const { rows } = await query(
    `SELECT * FROM deals WHERE title ILIKE $1 AND deleted_at IS NULL${orgClause('organization_id', params)} ORDER BY created_at DESC LIMIT 1`,
    params
  );
  const deal = rows[0];
  if (!deal) {
    return { content: `I couldn't find a deal matching "${dealTitle}". Check CRM > Deals for the exact title.` };
  }

  const { proposal } = await createProposalFromDealRecord(deal.id, userId);
  return {
    content: `Done. Generated a proposal from "${deal.title}" (₹${Number(proposal.total_amount).toLocaleString(
      'en-IN'
    )} incl. tax, PDF + DOCX generated). Open Documents to review before sending.`,
    meta: { proposalId: proposal.id, dealId: deal.id },
  };
}

export async function createProjectAction(projectType, clientName, userId) {
  const client = await findOrCreateClient(clientName, userId);
  const label = projectType.trim().replace(/\b\w/g, (c) => c.toUpperCase());
  const name = `${label} — ${client.name}`;

  const { rows } = await query(
    `INSERT INTO projects (client_id, name, status, organization_id) VALUES ($1, $2, 'planning', $3) RETURNING *`,
    [client.id, name, client.organization_id]
  );
  const project = rows[0];

  return {
    content: `Done. Created project "${project.name}" for ${client.name} (status: planning). Open Projects to add tasks, a budget, and a timeline.`,
    meta: { projectId: project.id, clientId: client.id },
  };
}

export async function createTaskInProjectAction(title, projectName, userId) {
  const pp = [`%${projectName}%`];
  const { rows: projectRows } = await query(
    `SELECT * FROM projects WHERE name ILIKE $1 AND deleted_at IS NULL${orgClause('organization_id', pp)} ORDER BY created_at DESC LIMIT 1`,
    pp
  );
  const project = projectRows[0];
  if (!project) {
    return { content: `I couldn't find a project matching "${projectName}". Check Projects for the exact name.` };
  }

  const { rows } = await query(
    `INSERT INTO tasks (project_id, title, status, priority, organization_id) VALUES ($1, $2, 'todo', 'medium', $3) RETURNING *`,
    [project.id, title, project.organization_id]
  );

  return {
    content: `Done. Added task "${title}" to ${project.name}.`,
    meta: { taskId: rows[0].id, projectId: project.id },
  };
}

export async function listOverdueTasks() {
  const p = [];
  const { rows } = await query(
    `SELECT t.title, t.due_date, p.name AS project_name
     FROM tasks t JOIN projects p ON p.id = t.project_id
     WHERE t.due_date < CURRENT_DATE AND t.status != 'done' AND t.parent_task_id IS NULL AND t.deleted_at IS NULL${orgClause('p.organization_id', p)}
     ORDER BY t.due_date ASC LIMIT 15`,
    p
  );
  if (rows.length === 0) return { content: 'No overdue tasks — nice work.' };

  const lines = rows
    .map((r) => `- ${r.title} (${r.project_name}) — was due ${new Date(r.due_date).toLocaleDateString('en-IN')}`)
    .join('\n');
  return { content: `${rows.length} overdue task(s):\n${lines}`, meta: { kind: 'task_list', tasks: rows } };
}

export async function summarizeProjectProgress(projectName) {
  const params = projectName ? [`%${projectName}%`] : [];
  const projectFilter = (projectName ? 'AND p.name ILIKE $1' : '') + orgClause('p.organization_id', params);

  const { rows } = await query(
    `SELECT p.id, p.name, p.status,
       COUNT(t.id)::int AS task_count,
       COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS done_count
     FROM projects p
     LEFT JOIN tasks t ON t.project_id = p.id AND t.parent_task_id IS NULL
     WHERE p.status IN ('planning', 'active', 'on_hold') AND p.deleted_at IS NULL ${projectFilter}
     GROUP BY p.id
     ORDER BY p.created_at DESC LIMIT 10`,
    params
  );
  if (rows.length === 0) {
    return {
      content: projectName ? `I couldn't find an active project matching "${projectName}".` : 'No active projects right now.',
    };
  }

  const lines = rows
    .map((r) => {
      const pct = r.task_count > 0 ? Math.round((r.done_count / r.task_count) * 100) : 0;
      return `- ${r.name}: ${r.done_count}/${r.task_count} tasks done (${pct}%), status: ${r.status}`;
    })
    .join('\n');
  return { content: `Project progress:\n${lines}`, meta: { kind: 'project_progress', projects: rows } };
}

export async function listPendingQuotations() {
  const p = [];
  const { rows } = await query(
    `SELECT p.title, c.name AS client_name, p.total_amount
     FROM proposals p LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.status IN ('draft', 'sent') AND p.deleted_at IS NULL${orgClause('p.organization_id', p)}
     ORDER BY p.created_at DESC LIMIT 10`,
    p
  );
  if (rows.length === 0) return { content: 'No pending quotations right now.' };

  const lines = rows.map((r) => `- ${r.title}${r.client_name ? ` (${r.client_name})` : ''}`).join('\n');
  return { content: `There are ${rows.length} pending quotation(s):\n${lines}` };
}

export async function listPendingInvoices() {
  const p = [];
  const { rows } = await query(
    `SELECT COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0) AS total
     FROM invoices WHERE status IN ('unpaid', 'overdue') AND deleted_at IS NULL${orgClause('organization_id', p)}`,
    p
  );
  const { count, total } = rows[0];
  if (count === 0) return { content: 'No pending invoices right now.' };
  return {
    content: `There are ${count} pending invoice(s) worth ₹${Number(total).toLocaleString('en-IN')}. Would you like a reminder sent?`,
    meta: { kind: 'invoice_summary', count, total },
  };
}

export async function generateSocialContent(platform, topic, userId) {
  const resolvedPlatform = (platform || 'instagram').toLowerCase();
  const resolvedTopic = topic?.trim() || 'HFA Digital Creations';

  const item = await generateContent({
    topic: resolvedTopic,
    platform: resolvedPlatform,
    createdBy: userId,
  });

  return {
    content: `Generated. **${item.hook}**\n\n${item.caption}\n\n${item.hashtags}\n\nSuggested time: ${item.suggested_posting_time}\n\nOpen Marketing to review and schedule it.`,
    meta: { contentItemId: item.id },
  };
}
