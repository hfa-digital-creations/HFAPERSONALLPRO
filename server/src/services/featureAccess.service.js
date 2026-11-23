import { query } from '../config/db.js';
import { FEATURE_KEYS, isValidFeatureKey } from '../config/features.js';
import { ApiError } from '../utils/apiError.js';

// super_admin and owner are never gated — a disabled-feature row for
// either would just be a confusing dead toggle in the UI.
const UNGATABLE_ROLES = new Set(['super_admin', 'owner']);

// Plan-based gating only activates once a super admin actually assigns a
// plan to an organization (organizations.plan_id) — every organization
// that predates the plans/subscriptions system has plan_id = NULL and
// stays fully unrestricted by plan, exactly as it always was. Once a
// plan IS assigned: an active/trialing subscription unlocks that plan's
// feature set; anything else (none/past_due/cancelled) locks every
// plan-gated key — that's the actual enforcement moment for a lapsed
// subscription. Returns null (no restriction) or a Set of allowed keys.
async function getPlanAllowedFeatures(organizationId) {
  if (!organizationId) return null;

  const { rows } = await query(
    `SELECT o.plan_id, o.subscription_status
     FROM organizations o WHERE o.id = $1`,
    [organizationId]
  );
  const org = rows[0];
  if (!org || !org.plan_id) return null;

  if (!['active', 'trialing'].includes(org.subscription_status)) {
    return new Set(); // plan assigned but not currently valid — lock everything plan-gated
  }

  const { rows: features } = await query(`SELECT feature_key FROM plan_features WHERE plan_id = $1`, [org.plan_id]);
  return new Set(features.map((f) => f.feature_key));
}

// Returns the full feature map for a user: every key defaults to true
// unless explicitly overridden false or excluded by the organization's
// plan. Empty overrides + no plan assigned = everything on, so this is
// cheap for the overwhelming majority of users/organizations today.
export async function getEffectiveFeatureMap(userId, role, organizationId) {
  const map = Object.fromEntries(FEATURE_KEYS.map((k) => [k, true]));
  if (UNGATABLE_ROLES.has(role)) return map;

  const planAllowed = await getPlanAllowedFeatures(organizationId);
  if (planAllowed) {
    for (const key of FEATURE_KEYS) map[key] = planAllowed.has(key);
  }

  const { rows } = await query(
    `SELECT feature_key, enabled FROM user_feature_overrides WHERE user_id = $1`,
    [userId]
  );
  for (const row of rows) {
    // A per-user override can only ever narrow access further, never
    // re-enable something the organization's plan already excludes —
    // otherwise a stale "enabled" override would silently bypass a
    // lapsed subscription's lock.
    if (isValidFeatureKey(row.feature_key) && map[row.feature_key] !== false) {
      map[row.feature_key] = row.enabled;
    }
  }
  return map;
}

export async function isFeatureEnabledForUser(userId, role, featureKey, organizationId) {
  if (UNGATABLE_ROLES.has(role)) return true;

  const planAllowed = await getPlanAllowedFeatures(organizationId);
  if (planAllowed && !planAllowed.has(featureKey)) return false;

  const { rows } = await query(
    `SELECT enabled FROM user_feature_overrides WHERE user_id = $1 AND feature_key = $2`,
    [userId, featureKey]
  );
  return rows.length === 0 ? true : rows[0].enabled;
}

export async function setFeatureOverride(userId, featureKey, enabled, updatedBy) {
  if (!isValidFeatureKey(featureKey)) throw new ApiError(400, `Unknown feature key: ${featureKey}`);
  const { rows } = await query(
    `INSERT INTO user_feature_overrides (user_id, feature_key, enabled, updated_by)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, feature_key)
     DO UPDATE SET enabled = $3, updated_by = $4, updated_at = now()
     RETURNING feature_key, enabled`,
    [userId, featureKey, enabled, updatedBy]
  );
  return rows[0];
}
