import { query } from '../config/db.js';

async function logRouting(metaLeadId, clientId, eventType, { ruleId = null, assignedUserId = null, duplicateMatchField = null, reason = null } = {}) {
  await query(
    `INSERT INTO meta_lead_routing_log (meta_lead_id, client_id, event_type, rule_id, assigned_user_id, duplicate_match_field, reason)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [metaLeadId, clientId, eventType, ruleId, assignedUserId, duplicateMatchField, reason]
  );
}

async function findMatchingRule(metaLead) {
  const { rows } = await query(
    `SELECT * FROM meta_routing_rules
     WHERE is_active = true
       AND deleted_at IS NULL
       AND (
         match_type = 'all'
         OR (match_type = 'campaign' AND match_value = $1)
         OR (match_type = 'city' AND lower(match_value) = lower($2))
         OR (match_type = 'state' AND lower(match_value) = lower($3))
       )
     ORDER BY priority ASC, created_at ASC
     LIMIT 1`,
    [metaLead.campaign_id || null, metaLead.city || null, metaLead.state || null]
  );
  return rows[0] || null;
}

// Filters a rule's stored user_pool down to currently-active users,
// preserving the pool's own stored order (used as the tie-break for
// workload and the starting point for round-robin).
async function activePoolUserIds(userPool) {
  const poolIds = Array.isArray(userPool) ? userPool : [];
  if (poolIds.length === 0) return [];
  const { rows } = await query('SELECT id FROM users WHERE id = ANY($1::uuid[]) AND is_active = true', [poolIds]);
  const activeSet = new Set(rows.map((r) => r.id));
  return poolIds.filter((id) => activeSet.has(id));
}

function nextInRotation(pool, lastAssignedUserId) {
  if (!lastAssignedUserId) return pool[0];
  const idx = pool.indexOf(lastAssignedUserId);
  if (idx === -1) return pool[0]; // pointer no longer in the (possibly-edited) pool
  return pool[(idx + 1) % pool.length];
}

async function leastLoadedUser(pool) {
  const { rows } = await query(
    `SELECT owner_id, COUNT(*)::int AS cnt FROM clients WHERE owner_id = ANY($1::uuid[]) AND status = 'lead' GROUP BY owner_id`,
    [pool]
  );
  const countByUser = new Map(rows.map((r) => [r.owner_id, r.cnt]));
  let best = pool[0];
  let bestCount = countByUser.get(pool[0]) || 0;
  for (const userId of pool.slice(1)) {
    const count = countByUser.get(userId) || 0;
    if (count < bestCount) {
      best = userId;
      bestCount = count;
    }
  }
  return best;
}

// Called from metaLeads.service.js's ingestLead() right after a
// genuinely NEW client is created (never on the duplicate-reuse path).
// Never throws — a routing failure must never break lead capture; any
// error is caught and logged as an 'unassigned' row, leaving owner_id
// NULL exactly like this app's behavior before Phase 49 existed.
export async function routeLead(client, metaLead) {
  {
    const { resolveOrgIdFromClient } = await import('./permissions.service.js');
    const { isAutomationOn } = await import('./automationSwitches.service.js');
    if (!(await isAutomationOn(await resolveOrgIdFromClient(client.id).catch(() => null), 'meta_lead_routing'))) return; // switched off in Settings
  }
  try {
    const rule = await findMatchingRule(metaLead);
    if (!rule) {
      await logRouting(metaLead.id, client.id, 'unassigned', { reason: 'no active rule matched' });
      return;
    }

    const pool = await activePoolUserIds(rule.user_pool);
    if (pool.length === 0) {
      await logRouting(metaLead.id, client.id, 'unassigned', {
        ruleId: rule.id,
        reason: `rule "${rule.name}" matched but its user pool is empty or all inactive`,
      });
      return;
    }

    let assignedUserId;
    if (rule.assignment_method === 'fixed_user') {
      assignedUserId = pool[0];
    } else if (rule.assignment_method === 'round_robin') {
      assignedUserId = nextInRotation(pool, rule.last_assigned_user_id);
      await query('UPDATE meta_routing_rules SET last_assigned_user_id = $2, updated_at = now() WHERE id = $1', [rule.id, assignedUserId]);
    } else {
      assignedUserId = await leastLoadedUser(pool);
    }

    await query('UPDATE clients SET owner_id = $2 WHERE id = $1', [client.id, assignedUserId]);
    await logRouting(metaLead.id, client.id, 'assigned', {
      ruleId: rule.id,
      assignedUserId,
      reason: `matched rule "${rule.name}" (${rule.assignment_method})`,
    });
  } catch (err) {
    console.error('[meta] lead routing failed:', err);
    await logRouting(metaLead.id, client.id, 'unassigned', { reason: `error: ${err.message}` }).catch(() => {});
  }
}
