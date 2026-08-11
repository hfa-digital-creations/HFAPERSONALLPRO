import { query } from '../config/db.js';
import { FEATURE_KEYS, isValidFeatureKey } from '../config/features.js';
import { ApiError } from '../utils/apiError.js';

// super_admin and owner are never gated — a disabled-feature row for
// either would just be a confusing dead toggle in the UI.
const UNGATABLE_ROLES = new Set(['super_admin', 'owner']);

// Returns the full feature map for a user: every key defaults to true
// unless explicitly overridden false. Empty overrides = everything on,
// so this is cheap for the overwhelming majority of users.
export async function getEffectiveFeatureMap(userId, role) {
  const map = Object.fromEntries(FEATURE_KEYS.map((k) => [k, true]));
  if (UNGATABLE_ROLES.has(role)) return map;

  const { rows } = await query(
    `SELECT feature_key, enabled FROM user_feature_overrides WHERE user_id = $1`,
    [userId]
  );
  for (const row of rows) {
    if (isValidFeatureKey(row.feature_key)) map[row.feature_key] = row.enabled;
  }
  return map;
}

export async function isFeatureEnabledForUser(userId, role, featureKey) {
  if (UNGATABLE_ROLES.has(role)) return true;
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
