import { query } from '../config/db.js';
import { generateContent } from '../services/marketing.service.js';
import { generateCeoDigest } from '../services/ceoMode.service.js';
import { createProposalRecord, convertProposalToInvoiceRecord } from '../controllers/proposals.controller.js';
import { createProposalFromDealRecord } from '../controllers/deals.controller.js';

/**
 * Lightweight intent router for the CEO Agent's example flows from the
 * product spec ("Create quotation for AM Properties.", "Show pending
 * quotations."). This runs before the LLM call so these actions work
 * deterministically even on the stub provider — real NL understanding
 * (arbitrary phrasing, multi-turn slot filling) is a later-phase upgrade
 * once Ollama function-calling is wired in.
 */
const CREATE_QUOTATION_RE = /create\s+(?:a\s+)?(?:quotation|proposal)\s+for\s+(.+?)[.!?]*$/i;
const PENDING_QUOTATIONS_RE = /(?:show|list).*pending.*(?:quotation|proposal)/i;
const PENDING_INVOICES_RE = /(?:show|list).*pending.*invoice/i;
const GENERATE_CONTENT_RE =
  /generate\s+(?:an?\s+)?(instagram|facebook|linkedin)?\s*(reel|post|caption|carousel)\s*(?:for|about)?\s*(.+?)?[.!?]*$/i;
const CEO_MODE_RE = /how('?s| is)\s+(my|the|our)\s+(company|business)\s+doing|business\s+overview|company\s+overview/i;
const PIPELINE_SUMMARY_RE =
  /(?:show|what'?s?)\s+(?:my|the|our)\s+(?:sales\s+)?pipeline|(?:show|list)\s+(?:my\s+)?open\s+deals|how\s+many\s+(?:open\s+)?deals/i;
const CREATE_DEAL_RE =
  /(?:create|add|log)\s+(?:a\s+)?deal\s+for\s+(.+?)\s+worth\s+(?:rs\.?|₹|inr)?\s*([\d,]+(?:\.\d+)?)[.!?]*$/i;
const CONVERT_QUOTATION_RE =
  /convert\s+(?:the\s+)?(?:quotation|proposal)\s+for\s+(.+?)\s+(?:to|into)\s+(?:an\s+)?invoice[.!?]*$/i;
const DEAL_TO_PROPOSAL_RE = /turn\s+(?:the\s+)?deal\s+(.+?)\s+into\s+a\s+proposal[.!?]*$/i;
const CREATE_PROJECT_RE = /create\s+a\s+(.+?)\s+project\s+for\s+(.+?)[.!?]*$/i;
const CREATE_TASK_RE = /(?:create|add)\s+a\s+task\s+(?:called\s+|titled\s+)?["']?(.+?)["']?\s+(?:in|to)\s+(?:the\s+)?project\s+(.+?)[.!?]*$/i;
const OVERDUE_TASKS_RE = /(?:show|list|what).*overdue\s+tasks/i;
const PROJECT_PROGRESS_RE =
  /summarize\s+(?:today'?s\s+)?project\s+progress|project\s+progress\s+summary|how\s+is\s+(?:the\s+)?project\s+(.+?)\s+doing[.!?]*$/i;

async function findOrCreateClient(name, userId) {
  const existing = await query('SELECT * FROM clients WHERE name ILIKE $1 LIMIT 1', [name]);
  if (existing.rows[0]) return existing.rows[0];

  const { rows } = await query(
    `INSERT INTO clients (name, status, owner_id) VALUES ($1, 'lead', $2) RETURNING *`,
    [name, userId]
  );
  return rows[0];
}

async function createQuotation(clientName, userId) {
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

async function listPipelineSummary() {
  const { rows } = await query(
    `SELECT d.title, d.value, s.name AS stage_name, s.probability_pct, s.is_won, s.is_lost
     FROM deals d JOIN pipeline_stages s ON s.id = d.stage_id
     ORDER BY d.created_at DESC`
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
  };
}

async function createDealAction(clientName, amountStr, userId) {
  const client = await findOrCreateClient(clientName, userId);
  const amount = Number(amountStr.replace(/,/g, ''));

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
    `INSERT INTO deals (client_id, pipeline_id, stage_id, title, value, owner_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [client.id, pipeline.id, firstStage.id, `Deal with ${client.name}`, amount, userId]
  );
  const deal = rows[0];

  return {
    content: `Done. Added a ₹${amount.toLocaleString('en-IN')} deal for ${client.name} in "${firstStage.name}". Open CRM > Deals to move it along the pipeline.`,
    meta: { dealId: deal.id },
  };
}

async function convertQuotationToInvoiceAction(clientName, userId) {
  const { rows } = await query(
    `SELECT p.* FROM proposals p JOIN clients c ON c.id = p.client_id
     WHERE c.name ILIKE $1 AND p.status IN ('draft', 'sent')
     ORDER BY p.created_at DESC LIMIT 1`,
    [`%${clientName}%`]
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

async function dealToProposalAction(dealTitle, userId) {
  const { rows } = await query('SELECT * FROM deals WHERE title ILIKE $1 ORDER BY created_at DESC LIMIT 1', [
    `%${dealTitle}%`,
  ]);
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

async function createProjectAction(projectType, clientName, userId) {
  const client = await findOrCreateClient(clientName, userId);
  const label = projectType.trim().replace(/\b\w/g, (c) => c.toUpperCase());
  const name = `${label} — ${client.name}`;

  const { rows } = await query(
    `INSERT INTO projects (client_id, name, status) VALUES ($1, $2, 'planning') RETURNING *`,
    [client.id, name]
  );
  const project = rows[0];

  return {
    content: `Done. Created project "${project.name}" for ${client.name} (status: planning). Open Projects to add tasks, a budget, and a timeline.`,
    meta: { projectId: project.id, clientId: client.id },
  };
}

async function createTaskInProjectAction(title, projectName, userId) {
  const { rows: projectRows } = await query(
    'SELECT * FROM projects WHERE name ILIKE $1 ORDER BY created_at DESC LIMIT 1',
    [`%${projectName}%`]
  );
  const project = projectRows[0];
  if (!project) {
    return { content: `I couldn't find a project matching "${projectName}". Check Projects for the exact name.` };
  }

  const { rows } = await query(
    `INSERT INTO tasks (project_id, title, status, priority) VALUES ($1, $2, 'todo', 'medium') RETURNING *`,
    [project.id, title]
  );

  return {
    content: `Done. Added task "${title}" to ${project.name}.`,
    meta: { taskId: rows[0].id, projectId: project.id },
  };
}

async function listOverdueTasks() {
  const { rows } = await query(
    `SELECT t.title, t.due_date, p.name AS project_name
     FROM tasks t JOIN projects p ON p.id = t.project_id
     WHERE t.due_date < CURRENT_DATE AND t.status != 'done' AND t.parent_task_id IS NULL
     ORDER BY t.due_date ASC LIMIT 15`
  );
  if (rows.length === 0) return { content: 'No overdue tasks — nice work.' };

  const lines = rows
    .map((r) => `- ${r.title} (${r.project_name}) — was due ${new Date(r.due_date).toLocaleDateString('en-IN')}`)
    .join('\n');
  return { content: `${rows.length} overdue task(s):\n${lines}` };
}

async function summarizeProjectProgress(projectName) {
  const projectFilter = projectName ? 'AND p.name ILIKE $1' : '';
  const params = projectName ? [`%${projectName}%`] : [];

  const { rows } = await query(
    `SELECT p.id, p.name, p.status,
       COUNT(t.id)::int AS task_count,
       COUNT(t.id) FILTER (WHERE t.status = 'done')::int AS done_count
     FROM projects p
     LEFT JOIN tasks t ON t.project_id = p.id AND t.parent_task_id IS NULL
     WHERE p.status IN ('planning', 'active', 'on_hold') ${projectFilter}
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
  return { content: `Project progress:\n${lines}` };
}

async function listPendingQuotations() {
  const { rows } = await query(
    `SELECT p.title, c.name AS client_name, p.total_amount
     FROM proposals p LEFT JOIN clients c ON c.id = p.client_id
     WHERE p.status IN ('draft', 'sent')
     ORDER BY p.created_at DESC LIMIT 10`
  );
  if (rows.length === 0) return { content: 'No pending quotations right now.' };

  const lines = rows.map((r) => `- ${r.title}${r.client_name ? ` (${r.client_name})` : ''}`).join('\n');
  return { content: `There are ${rows.length} pending quotation(s):\n${lines}` };
}

async function listPendingInvoices() {
  const { rows } = await query(
    `SELECT COUNT(*)::int AS count, COALESCE(SUM(total_amount), 0) AS total
     FROM invoices WHERE status IN ('unpaid', 'overdue')`
  );
  const { count, total } = rows[0];
  if (count === 0) return { content: 'No pending invoices right now.' };
  return { content: `There are ${count} pending invoice(s) worth ₹${Number(total).toLocaleString('en-IN')}. Would you like a reminder sent?` };
}

async function generateSocialContent(platform, topic, userId) {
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

export async function tryHandleAction(message, userId) {
  const createTaskMatch = CREATE_TASK_RE.exec(message);
  if (createTaskMatch) {
    return createTaskInProjectAction(createTaskMatch[1].trim(), createTaskMatch[2].trim(), userId);
  }
  const createProjectMatch = CREATE_PROJECT_RE.exec(message);
  if (createProjectMatch) {
    return createProjectAction(createProjectMatch[1].trim(), createProjectMatch[2].trim(), userId);
  }
  if (OVERDUE_TASKS_RE.test(message)) {
    return listOverdueTasks();
  }
  const progressMatch = PROJECT_PROGRESS_RE.exec(message);
  if (progressMatch) {
    return summarizeProjectProgress(progressMatch[1]?.trim());
  }
  const dealToProposalMatch = DEAL_TO_PROPOSAL_RE.exec(message);
  if (dealToProposalMatch) {
    return dealToProposalAction(dealToProposalMatch[1].trim(), userId);
  }
  const convertQuotationMatch = CONVERT_QUOTATION_RE.exec(message);
  if (convertQuotationMatch) {
    return convertQuotationToInvoiceAction(convertQuotationMatch[1].trim(), userId);
  }
  const createDealMatch = CREATE_DEAL_RE.exec(message);
  if (createDealMatch) {
    return createDealAction(createDealMatch[1].trim(), createDealMatch[2], userId);
  }
  if (PIPELINE_SUMMARY_RE.test(message)) {
    return listPipelineSummary();
  }
  const createMatch = CREATE_QUOTATION_RE.exec(message);
  if (createMatch) {
    return createQuotation(createMatch[1].trim(), userId);
  }
  if (PENDING_QUOTATIONS_RE.test(message)) {
    return listPendingQuotations();
  }
  if (PENDING_INVOICES_RE.test(message)) {
    return listPendingInvoices();
  }
  const contentMatch = GENERATE_CONTENT_RE.exec(message);
  if (contentMatch) {
    return generateSocialContent(contentMatch[1], contentMatch[3], userId);
  }
  if (CEO_MODE_RE.test(message)) {
    const { digest } = await generateCeoDigest();
    return { content: digest };
  }
  return null;
}
