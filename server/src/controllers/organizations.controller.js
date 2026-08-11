import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

// Organizations are super_admin-only end to end (routes/organizations.routes.js
// gates the whole router) — no organization-scoping needed here the way
// clients/projects/etc. need it, since only a system-wide role ever
// reaches these handlers.

export const listOrganizations = asyncHandler(async (req, res) => {
  const { search, status } = req.query;
  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    conditions.push(`o.name ILIKE $${params.length}`);
  }
  if (status) {
    params.push(status);
    conditions.push(`o.status = $${params.length}`);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const { rows } = await query(
    `SELECT o.*,
       (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = o.id AND u.role = 'admin') AS admin_count,
       (SELECT COUNT(*)::int FROM users u WHERE u.organization_id = o.id AND u.role = 'employee') AS employee_count
     FROM organizations o
     ${where}
     ORDER BY o.created_at DESC`,
    params
  );
  res.json({ organizations: rows });
});

export const getOrganization = asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT * FROM organizations WHERE id = $1`, [req.params.id]);
  const organization = rows[0];
  if (!organization) throw new ApiError(404, 'Organization not found');

  const { rows: userRows } = await query(
    `SELECT id, name, email, role, is_active, created_at FROM users WHERE organization_id = $1 ORDER BY role, name`,
    [req.params.id]
  );
  const { rows: statsRows } = await query(
    `SELECT
       (SELECT COUNT(*)::int FROM clients WHERE organization_id = $1) AS clients,
       (SELECT COUNT(*)::int FROM projects WHERE organization_id = $1) AS projects,
       (SELECT COUNT(*)::int FROM invoices WHERE organization_id = $1) AS invoices`,
    [req.params.id]
  );

  res.json({ organization, users: userRows, stats: statsRows[0] });
});

const createOrgSchema = z.object({ name: z.string().min(2).max(150) });

export const createOrganization = asyncHandler(async (req, res) => {
  const { name } = createOrgSchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO organizations (name, created_by) VALUES ($1, $2) RETURNING *`,
    [name, req.user.id]
  );
  res.status(201).json({ organization: rows[0] });
});

const updateOrgSchema = z.object({
  name: z.string().min(2).max(150).optional(),
  status: z.enum(['active', 'inactive']).optional(),
});

export const updateOrganization = asyncHandler(async (req, res) => {
  const body = updateOrgSchema.parse(req.body);
  const sets = [];
  const values = [];
  if (body.name !== undefined) { values.push(body.name); sets.push(`name = $${values.length}`); }
  if (body.status !== undefined) { values.push(body.status); sets.push(`status = $${values.length}`); }
  if (sets.length === 0) throw new ApiError(400, 'Nothing to update');

  values.push(req.params.id);
  const { rows } = await query(
    `UPDATE organizations SET ${sets.join(', ')}, updated_at = now() WHERE id = $${values.length} RETURNING *`,
    values
  );
  if (!rows[0]) throw new ApiError(404, 'Organization not found');
  res.json({ organization: rows[0] });
});
