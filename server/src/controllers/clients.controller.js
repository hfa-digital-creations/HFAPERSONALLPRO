import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { generateLeadInsights } from '../services/aiLeadInsights.service.js';
import { fireAutomationEvent } from '../services/automationEvents.service.js';
import { softDelete } from '../services/trash.service.js';
import { isSuperAdmin, assertResourceOrgAccess, orgScopeSql, getEffectiveOrganizationId } from '../services/permissions.service.js';

const clientSchema = z.object({
  name: z.string().min(1).max(150),
  company: z.string().max(150).optional(),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().max(30).optional(),
  status: z.enum(['lead', 'active', 'paused', 'churned']).optional(),
  notes: z.string().optional(),
  address: z.string().optional(),
  city: z.string().max(100).optional(),
  website: z.string().max(255).optional(),
  source: z.string().max(50).optional(),
  nextFollowUpDate: z.string().optional().nullable(),
  budget: z.string().max(100).optional(),
});

const CLIENT_COLUMN_MAP = {
  name: 'name',
  company: 'company',
  email: 'email',
  phone: 'phone',
  status: 'status',
  notes: 'notes',
  address: 'address',
  city: 'city',
  website: 'website',
  source: 'source',
  nextFollowUpDate: 'next_follow_up_date',
  budget: 'budget',
};

export const listClients = asyncHandler(async (req, res) => {
  const scope = orgScopeSql(req, 1, 'c.organization_id');
  const { rows } = await query(
    `SELECT c.*, u.name AS owner_name
     FROM clients c
     LEFT JOIN users u ON u.id = c.owner_id
     WHERE c.deleted_at IS NULL ${scope.clause}
     ORDER BY c.created_at DESC`,
    scope.params
  );
  res.json({ clients: rows });
});

export const getClient = asyncHandler(async (req, res) => {
  const { rows: orgCheckRows } = await query('SELECT organization_id FROM clients WHERE id = $1 AND deleted_at IS NULL', [req.params.id]);
  if (!orgCheckRows[0]) throw new ApiError(404, 'Client not found');
  assertResourceOrgAccess(req, orgCheckRows[0].organization_id);

  const [client, activities, projects, proposals, invoices, meetings] = await Promise.all([
    query(
      `SELECT c.*, u.name AS owner_name FROM clients c LEFT JOIN users u ON u.id = c.owner_id WHERE c.id = $1 AND c.deleted_at IS NULL`,
      [req.params.id]
    ),
    query(
      `SELECT a.*, u.name AS created_by_name FROM client_activities a
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.client_id = $1 ORDER BY a.created_at DESC`,
      [req.params.id]
    ),
    query(`SELECT id, name, status, due_date FROM projects WHERE client_id = $1 ORDER BY created_at DESC`, [
      req.params.id,
    ]),
    query(
      `SELECT id, title, status, total_amount, created_at FROM proposals WHERE client_id = $1 ORDER BY created_at DESC`,
      [req.params.id]
    ),
    query(
      `SELECT id, invoice_number, status, total_amount, due_date FROM invoices WHERE client_id = $1 ORDER BY created_at DESC`,
      [req.params.id]
    ),
    query(
      `SELECT id, title, scheduled_at, duration_minutes FROM meetings WHERE client_id = $1 ORDER BY scheduled_at DESC`,
      [req.params.id]
    ),
  ]);

  if (!client.rows[0]) throw new ApiError(404, 'Client not found');

  res.json({
    client: client.rows[0],
    activities: activities.rows,
    projects: projects.rows,
    proposals: proposals.rows,
    invoices: invoices.rows,
    meetings: meetings.rows,
  });
});

// Never trust an organizationId from the request body for a non-super-admin
// — always derive it from the authenticated user's own organization. A
// super admin has no organization of their own, so they must specify one
// explicitly (e.g. when creating a client on an org's behalf).
function resolveCreateOrgId(req) {
  if (isSuperAdmin(req.user.role)) {
    // "View as Organization" mode (see permissions.service.js) takes
    // priority over an explicit body field — while viewing as an org, a
    // super admin creates records IN that org without having to keep
    // passing its id manually.
    const orgId = getEffectiveOrganizationId(req) || req.body.organizationId;
    if (!orgId) throw new ApiError(400, 'organizationId is required (super admin has no default organization)');
    return orgId;
  }
  if (!req.user.organizationId) {
    throw new ApiError(403, 'Your account is not assigned to an organization yet — ask a super admin to assign one.');
  }
  return req.user.organizationId;
}

export const createClient = asyncHandler(async (req, res) => {
  const body = clientSchema.parse(req.body);
  const organizationId = resolveCreateOrgId(req);
  const { rows } = await query(
    `INSERT INTO clients (name, company, email, phone, status, notes, address, city, website, source, next_follow_up_date, owner_id, budget, organization_id)
     VALUES ($1, $2, $3, $4, COALESCE($5, 'lead'), $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING *`,
    [
      body.name,
      body.company || null,
      body.email || null,
      body.phone || null,
      body.status || null,
      body.notes || null,
      body.address || null,
      body.city || null,
      body.website || null,
      body.source || null,
      body.nextFollowUpDate || null,
      req.user.id,
      body.budget || null,
      organizationId,
    ]
  );

  if (rows[0].status === 'lead') {
    fireAutomationEvent('lead.created', {
      clientId: rows[0].id,
      name: rows[0].name,
      email: rows[0].email,
      phone: rows[0].phone,
      source: rows[0].source,
    }).catch((err) => console.error('[automation-events] lead.created failed:', err.message));
  }

  res.status(201).json({ client: rows[0] });
});

async function assertClientOrgAccess(req) {
  const { rows } = await query('SELECT organization_id FROM clients WHERE id = $1 AND deleted_at IS NULL', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Client not found');
  assertResourceOrgAccess(req, rows[0].organization_id);
}

export const updateClient = asyncHandler(async (req, res) => {
  await assertClientOrgAccess(req);
  const body = clientSchema.partial().parse(req.body);
  const fields = Object.keys(body);
  if (fields.length === 0) throw new ApiError(400, 'No fields to update');

  const previousStatus = fields.includes('status')
    ? (await query('SELECT status FROM clients WHERE id = $1', [req.params.id])).rows[0]?.status
    : null;

  const setClause = fields.map((f, i) => `${CLIENT_COLUMN_MAP[f]} = $${i + 2}`).join(', ');
  const values = fields.map((f) => body[f]);

  const { rows } = await query(
    `UPDATE clients SET ${setClause}, updated_at = now() WHERE id = $1 RETURNING *`,
    [req.params.id, ...values]
  );
  if (!rows[0]) throw new ApiError(404, 'Client not found');

  if (fields.includes('status') && previousStatus && previousStatus !== body.status) {
    await query(
      `INSERT INTO client_activities (client_id, type, content, created_by) VALUES ($1, 'status_change', $2, $3)`,
      [req.params.id, `Status changed from "${previousStatus}" to "${body.status}"`, req.user.id]
    );
    fireAutomationEvent('lead.updated', {
      clientId: rows[0].id,
      name: rows[0].name,
      previousStatus,
      status: body.status,
    }).catch((err) => console.error('[automation-events] lead.updated failed:', err.message));
  }

  res.json({ client: rows[0] });
});

export const deleteClient = asyncHandler(async (req, res) => {
  await assertClientOrgAccess(req);
  // payments.client_id is ON DELETE SET NULL (same reasoning as
  // invoices.controller.js#deleteInvoice — paid history should survive
  // a deleted client), but a still-pending/overdue payment orphaned
  // this way has no client left to collect from and would otherwise
  // silently inflate "Pending Payments" totals forever. Cancel first,
  // same as the invoice-delete path, so this class of leak can't
  // recur from either direction.
  await query(
    `UPDATE payments SET status = 'cancelled' WHERE client_id = $1 AND status IN ('pending', 'overdue')`,
    [req.params.id]
  );
  const deleted = await softDelete('client', req.params.id);
  if (!deleted) throw new ApiError(404, 'Client not found');
  res.status(204).send();
});

const activitySchema = z.object({
  type: z.enum(['note', 'call', 'meeting', 'email', 'status_change']).default('note'),
  content: z.string().min(1),
});

export const createActivity = asyncHandler(async (req, res) => {
  await assertClientOrgAccess(req);
  const body = activitySchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO client_activities (client_id, type, content, created_by) VALUES ($1, $2, $3, $4) RETURNING *`,
    [req.params.id, body.type, body.content, req.user.id]
  );
  res.status(201).json({ activity: rows[0] });
});

// A failed generation (bad API key, unparseable response, etc.) throws
// from the service and is wrapped into a 502 here — a 404 for a missing
// client is a real ApiError raised by the service itself and is
// rethrown as-is rather than mislabeled as an AI failure.
export const generateInsights = asyncHandler(async (req, res, next) => {
  try {
    await assertClientOrgAccess(req);
    const client = await generateLeadInsights(req.params.id, req.user.id);
    res.json({ client });
  } catch (err) {
    if (err instanceof ApiError) return next(err);
    next(new ApiError(502, `AI insights generation failed: ${err.message}`));
  }
});
