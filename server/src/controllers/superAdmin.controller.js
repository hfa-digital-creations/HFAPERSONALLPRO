import { z } from 'zod';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { FEATURE_KEYS } from '../config/features.js';
import { getEffectiveFeatureMap, setFeatureOverride } from '../services/featureAccess.service.js';
import { RESOURCES, ACTIONS } from '../config/permissions.js';
import { getEffectivePermissions, setUserPermission, isSuperAdmin, assertResourceOrgAccess } from '../services/permissions.service.js';
import { createInvite, listInvites, revokeInvite, getInviteById } from '../services/userInvite.service.js';
import { autoAssignUnassignedTasks } from '../services/projectAutoCreate.service.js';

// Everything in this file is reachable by both super_admin (system-wide,
// no organization restriction) and admin (their own organization's
// employees only) — routes/superAdmin.routes.js gates entry with
// requireRole('super_admin', 'admin'); the org-scoping and role-target
// restrictions happen here, per-handler, since they depend on which
// specific user/invite/project is being touched, not just the route.

// Resolves and validates the user a request is acting on, enforcing the
// admin-vs-super_admin boundary in one place: an admin may only ever
// target a user in their own organization, and never a super_admin/owner
// or another admin (spec section 3: "ADMIN must NOT... Modify SUPER_ADMIN",
// and Test 3 — admin creating/managing another admin is denied).
async function loadManageableTarget(actor, targetUserId) {
  const { rows } = await query('SELECT id, role, organization_id FROM users WHERE id = $1', [targetUserId]);
  const target = rows[0];
  if (!target) throw new ApiError(404, 'User not found');

  if (!isSuperAdmin(actor.role)) {
    if (!actor.organizationId || target.organization_id !== actor.organizationId) {
      throw new ApiError(404, 'User not found');
    }
    if (target.role !== 'employee') {
      throw new ApiError(403, "Admins can only manage employees, not other admins or super admins");
    }
  }
  return target;
}

export const listAllUsers = asyncHandler(async (req, res) => {
  const params = [];
  let where = '';
  if (!isSuperAdmin(req.user.role)) {
    if (!req.user.organizationId) return res.json({ users: [], featureKeys: FEATURE_KEYS, resources: RESOURCES, actions: ACTIONS });
    params.push(req.user.organizationId);
    where = `WHERE u.organization_id = $1`;
  }

  const { rows: users } = await query(
    `SELECT u.id, u.name, u.email, u.role, u.organization_id, u.is_active, u.email_verified, u.created_at, o.name AS organization_name
     FROM users u
     LEFT JOIN organizations o ON o.id = u.organization_id
     ${where}
     ORDER BY u.name ASC`,
    params
  );
  const users_ = await Promise.all(
    users.map(async (u) => ({ ...u, disabledFeatures: Object.entries(await getEffectiveFeatureMap(u.id, u.role))
      .filter(([, enabled]) => !enabled)
      .map(([key]) => key) }))
  );
  res.json({ users: users_, featureKeys: FEATURE_KEYS, resources: RESOURCES, actions: ACTIONS });
});

// Role and organization reassignment are super_admin-only capabilities —
// an admin can only toggle is_active on their own org's employees (spec:
// "ADMIN can... Activate/deactivate employees", nothing about roles/orgs).
const updateUserSchema = z.object({
  role: z.enum(['super_admin', 'owner', 'admin', 'employee']).optional(),
  isActive: z.boolean().optional(),
  organizationId: z.string().uuid().nullable().optional(),
});

export const updateUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const body = updateUserSchema.parse(req.body);
  if (id === req.user.id && (body.role || body.isActive === false)) {
    throw new ApiError(400, "You can't change your own role or deactivate yourself");
  }
  await loadManageableTarget(req.user, id);

  if (!isSuperAdmin(req.user.role) && (body.role !== undefined || body.organizationId !== undefined)) {
    throw new ApiError(403, "Admins can't change a user's role or organization — only super admins can");
  }

  const sets = [];
  const values = [];
  if (body.role !== undefined) { values.push(body.role); sets.push(`role = $${values.length}`); }
  if (body.isActive !== undefined) { values.push(body.isActive); sets.push(`is_active = $${values.length}`); }
  if (body.organizationId !== undefined) { values.push(body.organizationId); sets.push(`organization_id = $${values.length}`); }
  if (sets.length === 0) throw new ApiError(400, 'Nothing to update');

  values.push(id);
  const { rows } = await query(
    `UPDATE users SET ${sets.join(', ')} WHERE id = $${values.length}
     RETURNING id, name, email, role, organization_id, is_active, email_verified, created_at`,
    values
  );
  if (!rows[0]) throw new ApiError(404, 'User not found');
  res.json({ user: rows[0] });
});

const featureSchema = z.object({
  featureKey: z.enum(FEATURE_KEYS),
  enabled: z.boolean(),
});

export const setUserFeature = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await loadManageableTarget(req.user, id);
  const { featureKey, enabled } = featureSchema.parse(req.body);
  const override = await setFeatureOverride(id, featureKey, enabled, req.user.id);
  res.json({ override });
});

// Granular resource.action permissions — the finer-grained sibling of
// the feature toggle above. getUserPermissions returns the full grid for
// the checkbox UI; setUserPermission enforces the privilege-escalation
// guard (permissions.service.js) so an admin can never grant an employee
// something the admin doesn't hold themselves.
export const getUserPermissions = asyncHandler(async (req, res) => {
  const target = await loadManageableTarget(req.user, req.params.id);
  const permissions = await getEffectivePermissions(target.id, target.role);
  res.json({ permissions, resources: RESOURCES, actions: ACTIONS });
});

const setPermissionSchema = z.object({
  resource: z.enum(RESOURCES),
  action: z.enum(ACTIONS),
  granted: z.boolean(),
});

export const setUserPermissionHandler = asyncHandler(async (req, res) => {
  await loadManageableTarget(req.user, req.params.id);
  const { resource, action, granted } = setPermissionSchema.parse(req.body);
  const result = await setUserPermission({ actor: req.user, targetUserId: req.params.id, resource, action, granted });
  res.json({ permission: result });
});

// Invite role is capped at admin|employee — promoting someone to
// super_admin/owner is a deliberate updateUser action by an existing
// super admin, never something baked into the invite flow.
const createInviteSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(150),
  role: z.enum(['admin', 'employee']).default('employee'),
  designationId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  organizationId: z.string().uuid().optional(),
});

export const createUserInvite = asyncHandler(async (req, res) => {
  const body = createInviteSchema.parse(req.body);

  let organizationId;
  if (isSuperAdmin(req.user.role)) {
    organizationId = body.organizationId;
    if (!organizationId) throw new ApiError(400, 'organizationId is required');
  } else {
    // Admin: role is always forced to employee and org is always their
    // own — never trust a client-supplied role/organizationId here
    // (spec section 15: "ADMIN must NOT be allowed to manually select
    // another organization... derive organizationId = currentUser
    // .organizationId instead of trusting the frontend").
    if (!req.user.organizationId) throw new ApiError(403, 'Your account is not assigned to an organization yet.');
    if (body.role === 'admin') throw new ApiError(403, "Admins can't invite other admins.");
    organizationId = req.user.organizationId;
  }

  if (body.projectId) {
    const { rows } = await query('SELECT organization_id FROM projects WHERE id = $1 AND deleted_at IS NULL', [body.projectId]);
    if (!rows[0]) throw new ApiError(404, 'Project not found');
    if (rows[0].organization_id !== organizationId) {
      throw new ApiError(400, "That project doesn't belong to this organization.");
    }
  }

  const result = await createInvite({
    ...body,
    role: isSuperAdmin(req.user.role) ? body.role : 'employee',
    organizationId,
    invitedBy: req.user.id,
  });
  res.status(201).json(result);
});

export const getInvites = asyncHandler(async (req, res) => {
  let invites;
  if (isSuperAdmin(req.user.role)) {
    invites = await listInvites();
  } else if (req.user.organizationId) {
    invites = await listInvites({ organizationId: req.user.organizationId });
  } else {
    invites = [];
  }
  res.json({ invites });
});

export const revokeUserInvite = asyncHandler(async (req, res) => {
  if (!isSuperAdmin(req.user.role)) {
    const existing = await getInviteById(req.params.id);
    if (!existing || existing.organization_id !== req.user.organizationId) {
      throw new ApiError(404, 'Invite not found');
    }
  }
  const invite = await revokeInvite(req.params.id);
  res.json({ invite });
});

async function assertProjectManageAccess(req, projectId) {
  const { rows } = await query('SELECT organization_id FROM projects WHERE id = $1 AND deleted_at IS NULL', [projectId]);
  if (!rows[0]) throw new ApiError(404, 'Project not found');
  assertResourceOrgAccess(req.user, rows[0].organization_id);
}

export const addProjectMember = asyncHandler(async (req, res) => {
  const { id: projectId } = req.params;
  const { userId } = z.object({ userId: z.string().uuid() }).parse(req.body);
  await assertProjectManageAccess(req, projectId);

  const { rows: userRows } = await query('SELECT id FROM users WHERE id = $1', [userId]);
  if (!userRows[0]) throw new ApiError(404, 'User not found');

  const { rows } = await query(
    `INSERT INTO project_members (project_id, user_id, added_by) VALUES ($1, $2, $3)
     ON CONFLICT (project_id, user_id) DO NOTHING RETURNING *`,
    [projectId, userId, req.user.id]
  );

  let assignedCount = 0;
  if (rows[0]) {
    // Best-effort — a failure here shouldn't undo the membership that
    // just succeeded, same "enrichment step never blocks the core
    // action" stance as the rest of projectAutoCreate.service.js.
    try {
      assignedCount = await autoAssignUnassignedTasks(projectId);
    } catch (err) {
      console.error('[super-admin] auto-assign after adding member failed:', err.message);
    }
  }
  res.status(201).json({ member: rows[0] || null, tasksAssigned: assignedCount });
});

export const removeProjectMember = asyncHandler(async (req, res) => {
  const { id: projectId, userId } = req.params;
  await assertProjectManageAccess(req, projectId);
  await query('DELETE FROM project_members WHERE project_id = $1 AND user_id = $2', [projectId, userId]);
  res.status(204).send();
});

export const listProjectMembers = asyncHandler(async (req, res) => {
  const { id: projectId } = req.params;
  await assertProjectManageAccess(req, projectId);
  const { rows } = await query(
    `SELECT pm.user_id, u.name, u.email, u.role, d.title AS designation
     FROM project_members pm
     JOIN users u ON u.id = pm.user_id
     LEFT JOIN employees e ON e.user_id = u.id
     LEFT JOIN designations d ON d.id = e.designation_id
     WHERE pm.project_id = $1
     ORDER BY u.name ASC`,
    [projectId]
  );
  res.json({ members: rows });
});
