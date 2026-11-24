import { verifyAccessToken } from '../services/token.service.js';
import { isFeatureEnabledForUser } from '../services/featureAccess.service.js';
import { ApiError } from '../utils/apiError.js';
import { runWithDbOrg } from '../config/dbContext.js';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return next(new ApiError(401, 'Missing or invalid authorization header'));
  }

  const token = header.slice('Bearer '.length);
  try {
    const payload = verifyAccessToken(token);
    req.user = { id: payload.sub, role: payload.role, email: payload.email, organizationId: payload.organizationId ?? null };
    // The organization this request acts for — the database enforces it on the
    // organization-isolated tables (see config/dbContext.js, migration 100).
    // A super admin acts for an organization only while "viewing as" it.
    const orgId = ['super_admin', 'owner'].includes(payload.role) ? req.headers['x-view-as-organization'] || null : req.user.organizationId; // same rule as getEffectiveOrganizationId()
    runWithDbOrg(orgId, () => next());
  } catch {
    next(new ApiError(401, 'Access token is invalid or expired'));
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new ApiError(403, 'You do not have permission to perform this action'));
    }
    next();
  };
}

// Gates an entire module (e.g. the whole /api/crm router) behind a super
// admin's per-user feature toggle. Must run after requireAuth. A DB read
// per request, same cost class as any other per-request authorization
// check in this app — the table is tiny (only rows for explicitly
// disabled features exist).
export function requireFeature(featureKey) {
  return async (req, res, next) => {
    try {
      const enabled = await isFeatureEnabledForUser(req.user.id, req.user.role, featureKey, req.user.organizationId);
      if (!enabled) {
        return next(new ApiError(403, 'This feature has been disabled for your account'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
