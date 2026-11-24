import { AsyncLocalStorage } from 'node:async_hooks';
import { query } from '../config/db.js';
import { runWithDbOrg } from '../config/dbContext.js';

// Which organization an AI tool call is acting for. Set once around every
// tool invocation (chat orchestrator + live voice) from the calling user,
// so each tool's SQL can scope itself without every handler signature
// having to thread an organizationId through.
const storage = new AsyncLocalStorage();

export async function runWithToolContext(userId, fn) {
  const { rows } = await query('SELECT role, organization_id FROM users WHERE id = $1', [userId]);
  const user = rows[0];
  const ctx = {
    userId,
    organizationId: user?.organization_id || null,
    // A super admin has no org of their own and sees across all of them
    // (same as the REST API's unscoped default).
    unscoped: !user?.organization_id && ['super_admin', 'owner'].includes(user?.role),
  };
  return storage.run(ctx, () => runWithDbOrg(ctx.organizationId, fn));
}

export function currentOrgId() {
  return storage.getStore()?.organizationId || null;
}

/**
 * SQL fragment restricting `column` to the current organization, pushing
 * the param onto `params`. Returns '' for an unscoped super admin; outside
 * any context (or for a user with no org) it matches nothing, never
 * everything.
 */
export function orgClause(column, params) {
  const store = storage.getStore();
  if (store?.unscoped) return '';
  if (!store?.organizationId) return ' AND false';
  params.push(store.organizationId);
  return ` AND ${column} = $${params.length}`;
}
