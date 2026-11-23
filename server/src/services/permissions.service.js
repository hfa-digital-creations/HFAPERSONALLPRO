import { query } from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { RESOURCES, ACTIONS, isValidResource, isValidAction } from '../config/permissions.js';

// 'owner' is a legacy role (see 001_core_auth.sql / 068_super_admin.sql)
// that predates super_admin and is treated as its peer everywhere else in
// this codebase (featureAccess.service.js's UNGATABLE_ROLES, various
// `role IN ('super_admin','owner',...)` admin-notification queries) — kept
// consistent here rather than introduced as a new exception.
export function isSuperAdmin(role) {
  return role === 'super_admin' || role === 'owner';
}

// Single-permission check — used by requirePermission() and by controllers
// doing a one-off check (e.g. before allowing a grant). Queries the
// override table first (an explicit per-user grant/revoke always wins),
// falling back to the role's default.
export async function hasPermission(userId, role, resource, action) {
  if (isSuperAdmin(role)) return true;

  const { rows: overrideRows } = await query(
    `SELECT granted FROM user_permissions WHERE user_id = $1 AND resource = $2 AND action = $3`,
    [userId, resource, action]
  );
  if (overrideRows.length > 0) return overrideRows[0].granted;

  const { rows: defaultRows } = await query(
    `SELECT 1 FROM role_default_permissions WHERE role = $1 AND resource = $2 AND action = $3`,
    [role, resource, action]
  );
  return defaultRows.length > 0;
}

// Full effective grid for a user — used by the "Employee Permissions"
// checkbox UI and by /auth/me so the frontend's can()/hasPermission()
// helpers have the full picture without a request per checkbox.
export async function getEffectivePermissions(userId, role) {
  const grid = {};
  for (const resource of RESOURCES) {
    grid[resource] = {};
    for (const action of ACTIONS) grid[resource][action] = false;
  }

  if (isSuperAdmin(role)) {
    for (const resource of RESOURCES) for (const action of ACTIONS) grid[resource][action] = true;
    return grid;
  }

  const { rows: defaults } = await query(`SELECT resource, action FROM role_default_permissions WHERE role = $1`, [role]);
  for (const row of defaults) {
    if (grid[row.resource]) grid[row.resource][row.action] = true;
  }

  const { rows: overrides } = await query(`SELECT resource, action, granted FROM user_permissions WHERE user_id = $1`, [userId]);
  for (const row of overrides) {
    if (grid[row.resource]) grid[row.resource][row.action] = row.granted;
  }

  return grid;
}

// The privilege-escalation guard (spec section 9): a non-super-admin actor
// can only grant a permission they themselves currently hold. Throws
// rather than silently capping, so the caller gets an explicit 403 instead
// of a grant that quietly didn't take effect.
export async function setUserPermission({ actor, targetUserId, resource, action, granted }) {
  if (!isValidResource(resource) || !isValidAction(action)) {
    throw new ApiError(400, `Unknown permission: ${resource}.${action}`);
  }

  if (granted && !isSuperAdmin(actor.role)) {
    const actorHasIt = await hasPermission(actor.id, actor.role, resource, action);
    if (!actorHasIt) {
      throw new ApiError(403, `You can't grant "${resource}.${action}" — you don't have it yourself.`);
    }
  }

  const { rows } = await query(
    `INSERT INTO user_permissions (user_id, resource, action, granted, granted_by)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, resource, action)
     DO UPDATE SET granted = $4, granted_by = $5, granted_at = now()
     RETURNING resource, action, granted`,
    [targetUserId, resource, action, granted, actor.id]
  );
  return rows[0];
}

// Invoices/proposals/deals are created from several entry points that
// have no req.user at all (the WhatsApp AI quotation flow, Razorpay
// webhooks, n8n automation actions) — so unlike clients/projects/tasks,
// their organization_id is always derived from their client, never from
// a request. Falls back to null (never guesses a default org) if the
// client itself has none, which the caller can surface as a clear error
// rather than silently mis-scoping a record.
export async function resolveOrgIdFromClient(clientId) {
  if (!clientId) return null;
  const { rows } = await query('SELECT organization_id FROM clients WHERE id = $1', [clientId]);
  return rows[0]?.organization_id ?? null;
}

const VIEW_AS_ORG_HEADER = 'x-view-as-organization';

// A super admin has no organization of their own, so by default they see
// everything unscoped (organizationId => null). "View as Organization"
// mode (client/src/store/viewAsOrg.store.ts) lets them narrow that down
// to one specific org by sending this header on every request — set only
// by the frontend's own axios interceptor, and only ever consulted for a
// super_admin actor. A non-super-admin's own organizationId always wins
// regardless of any header they might send, so this can never be used to
// escalate out of a real admin/employee's own org.
export function getEffectiveOrganizationId(req) {
  if (isSuperAdmin(req.user.role)) {
    return req.headers[VIEW_AS_ORG_HEADER] || null;
  }
  return req.user.organizationId;
}

// Used after fetching a single organization-scoped resource by id — 404,
// not 403, so a mismatched organization can't be distinguished from a
// genuinely nonexistent id (matches the spec's "must NEVER be able to
// retrieve... even via direct API request" — not even a confirmation
// that the row exists in someone else's org). A super admin not
// currently "viewing as" any organization has no effective org and so
// always passes — same as before "view as" mode existed.
export function assertResourceOrgAccess(req, resourceOrganizationId) {
  const effectiveOrgId = getEffectiveOrganizationId(req);
  if (!effectiveOrgId) return;
  if (effectiveOrgId !== resourceOrganizationId) {
    throw new ApiError(404, 'Not found');
  }
}

// Builds the WHERE-clause fragment + param for list/create queries so
// every controller scopes the same way instead of hand-rolling the
// super-admin-bypass check each time. `paramIndex` is the 1-based
// position this value will occupy in the query's parameter array.
export function orgScopeSql(req, paramIndex, column = 'organization_id') {
  const effectiveOrgId = getEffectiveOrganizationId(req);
  if (!effectiveOrgId) return { clause: '', params: [] };
  return { clause: `AND ${column} = $${paramIndex}`, params: [effectiveOrgId] };
}

// Express middleware form of hasPermission(), for routes where the check
// doesn't depend on a specific fetched resource (e.g. "can this user hit
// POST /clients at all").
export function requirePermission(resource, action) {
  return async (req, res, next) => {
    try {
      const allowed = await hasPermission(req.user.id, req.user.role, resource, action);
      if (!allowed) return next(new ApiError(403, `Missing permission: ${resource}.${action}`));
      next();
    } catch (err) {
      next(err);
    }
  };
}

// A super admin's job is platform administration (organizations, users,
// permissions) — not reading any one organization's confidential
// business data. Finance is the first module gated this way (real
// money/revenue records); unlike the other org-scoped resources, a
// super admin is never let in here at all, even in "View as
// Organization" mode. Kept as a named export (not baked into
// orgScopeSql) so it's easy to apply to more modules later without
// changing behavior for the ones already relying on the unscoped-by-
// default super admin bypass.
export function blockSuperAdmin(reason) {
  return (req, res, next) => {
    if (isSuperAdmin(req.user.role)) {
      return next(new ApiError(403, reason || 'Not accessible to super admins'));
    }
    next();
  };
}
