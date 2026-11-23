import { query } from '../config/db.js';

const MAX_ROWS = 15;

const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

/**
 * A compact, organization-scoped snapshot of the business, loaded into the
 * voice assistant's context when a session starts. Lets it answer the
 * common questions ("how many clients", "what's pending") instantly, with
 * no tool round-trip. Super admins (no organization) see everything; any
 * other user without an organization sees nothing.
 */
export async function buildVoiceSnapshot({ organizationId, role }) {
  if (!organizationId && role !== 'super_admin') return '';
  const scoped = Boolean(organizationId);
  const where = (alias = '') => {
    const p = alias ? `${alias}.` : '';
    return `${p}deleted_at IS NULL${scoped ? ` AND ${p}organization_id = $1` : ''}`;
  };
  const params = scoped ? [organizationId] : [];
  const q = (sql) => query(sql, params).then((r) => r.rows);

  const [clients, projects, deals, invoices, tasks] = await Promise.all([
    q(`SELECT name, status FROM clients WHERE ${where()} ORDER BY created_at DESC LIMIT ${MAX_ROWS + 1}`),
    q(
      `SELECT p.name, p.status, p.due_date, c.name AS client FROM projects p LEFT JOIN clients c ON c.id = p.client_id
       WHERE ${where('p')} ORDER BY p.created_at DESC LIMIT ${MAX_ROWS + 1}`
    ),
    q(
      `SELECT d.title, d.value, c.name AS client FROM deals d LEFT JOIN clients c ON c.id = d.client_id
       WHERE ${where('d')} ORDER BY d.created_at DESC LIMIT ${MAX_ROWS + 1}`
    ),
    q(
      `SELECT i.total_amount, i.status, i.due_date, c.name AS client FROM invoices i LEFT JOIN clients c ON c.id = i.client_id
       WHERE ${where('i')} AND i.status <> 'paid' ORDER BY i.due_date ASC NULLS LAST LIMIT ${MAX_ROWS + 1}`
    ),
    q(
      `SELECT title, status, due_date, priority FROM tasks
       WHERE ${where()} AND status <> 'done' ORDER BY due_date ASC NULLS LAST LIMIT ${MAX_ROWS + 1}`
    ),
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
  const list = (rows, fmt) =>
    rows.length === 0 ? 'none' : rows.slice(0, MAX_ROWS).map(fmt).join('; ') + (rows.length > MAX_ROWS ? '; …and more' : '');

  const overdueTasks = tasks.filter((t) => t.due_date && day(t.due_date) < today).length;
  const overdueInvoices = invoices.filter((i) => i.due_date && day(i.due_date) < today);

  return `

LIVE BUSINESS SNAPSHOT (as of ${today}; use this to answer instantly, use tools for anything deeper or for actions):
- Clients (${clients.length > MAX_ROWS ? `${MAX_ROWS}+` : clients.length}): ${list(clients, (c) => `${c.name} [${c.status}]`)}
- Projects (${projects.length > MAX_ROWS ? `${MAX_ROWS}+` : projects.length}): ${list(projects, (p) => `${p.name}${p.client ? ` for ${p.client}` : ''} [${p.status}${p.due_date ? `, due ${day(p.due_date)}` : ''}]`)}
- Deals (${deals.length > MAX_ROWS ? `${MAX_ROWS}+` : deals.length}): ${list(deals, (d) => `${d.title}${d.client ? ` (${d.client})` : ''} ${inr(d.value)}`)}
- Unpaid invoices (${invoices.length > MAX_ROWS ? `${MAX_ROWS}+` : invoices.length}, ${overdueInvoices.length} overdue, total ${inr(invoices.reduce((s, i) => s + Number(i.total_amount || 0), 0))}): ${list(invoices, (i) => `${i.client || 'unknown client'} ${inr(i.total_amount)}${i.due_date ? ` due ${day(i.due_date)}` : ''}`)}
- Open tasks (${tasks.length > MAX_ROWS ? `${MAX_ROWS}+` : tasks.length}, ${overdueTasks} overdue): ${list(tasks, (t) => `${t.title}${t.due_date ? ` due ${day(t.due_date)}` : ''}`)}`;
}
