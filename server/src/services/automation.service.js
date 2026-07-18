import { query } from '../config/db.js';
import { notifyUser } from './notification.service.js';

/**
 * Flat trigger -> action rule engine for tasks. Runs synchronously right
 * after a task write commits (called from projects.controller.js), not on
 * a queue — the volume here (single-tenant, one team) doesn't need
 * BullMQ/Redis, and synchronous execution means a rule failure surfaces
 * immediately in the request instead of silently vanishing into a worker.
 *
 * Actions only ever act on the *same* task that triggered them, and this
 * function is never called again for a write an automation itself made —
 * callers pass the rule's own action straight to the DB instead of
 * recursing back through here, so there's no risk of infinite rule chains.
 */
async function logRun(ruleId, taskId, result) {
  await query('INSERT INTO automation_runs (rule_id, task_id, result) VALUES ($1, $2, $3)', [ruleId, taskId, result]);
}

async function executeAction(rule, task) {
  switch (rule.action_type) {
    case 'notify_assignee': {
      if (!task.assignee_id) return 'skipped: task has no assignee';
      await notifyUser(task.assignee_id, {
        title: `Automation: ${rule.name}`,
        body: `Task "${task.title}" — ${rule.action_value || 'update'}`,
        link: `/projects/${task.project_id}`,
      });
      return `notified assignee of task "${task.title}"`;
    }
    case 'set_priority': {
      if (!['low', 'medium', 'high', 'urgent'].includes(rule.action_value)) return `skipped: invalid priority "${rule.action_value}"`;
      if (task.priority === rule.action_value) return 'skipped: already at target priority';
      await query('UPDATE tasks SET priority = $2, updated_at = now() WHERE id = $1', [task.id, rule.action_value]);
      return `set priority to ${rule.action_value}`;
    }
    case 'set_status': {
      if (!['todo', 'in_progress', 'review', 'done'].includes(rule.action_value)) return `skipped: invalid status "${rule.action_value}"`;
      if (task.status === rule.action_value) return 'skipped: already at target status';
      await query('UPDATE tasks SET status = $2, updated_at = now() WHERE id = $1', [task.id, rule.action_value]);
      return `set status to ${rule.action_value}`;
    }
    case 'add_checklist_item': {
      if (!rule.action_value) return 'skipped: no checklist item text configured';
      const { rows: existing } = await query(
        `SELECT id FROM checklists WHERE task_id = $1 AND title = 'Automation' LIMIT 1`,
        [task.id]
      );
      let checklistId = existing[0]?.id;
      if (!checklistId) {
        const { rows } = await query(
          `INSERT INTO checklists (task_id, title) VALUES ($1, 'Automation') RETURNING id`,
          [task.id]
        );
        checklistId = rows[0].id;
      }
      await query('INSERT INTO checklist_items (checklist_id, text) VALUES ($1, $2)', [checklistId, rule.action_value]);
      return `added checklist item "${rule.action_value}"`;
    }
    default:
      return `skipped: unknown action type "${rule.action_type}"`;
  }
}

async function findMatchingRules(projectId, triggerType, triggerValue) {
  const { rows } = await query(
    `SELECT * FROM automation_rules
     WHERE is_active = true
       AND (project_id IS NULL OR project_id = $1)
       AND trigger_type = $2
       AND (trigger_value IS NULL OR trigger_value = $3)`,
    [projectId, triggerType, triggerValue]
  );
  return rows;
}

export async function runTaskCreatedAutomations(task) {
  const rules = await findMatchingRules(task.project_id, 'task_created', null);
  for (const rule of rules) {
    const result = await executeAction(rule, task).catch((err) => `error: ${err.message}`);
    await logRun(rule.id, task.id, result);
  }
}

export async function runStatusChangedAutomations(task, previousStatus) {
  if (task.status === previousStatus) return;
  const rules = await findMatchingRules(task.project_id, 'status_changed', task.status);
  for (const rule of rules) {
    const result = await executeAction(rule, task).catch((err) => `error: ${err.message}`);
    await logRun(rule.id, task.id, result);
  }
}

export async function runPriorityChangedAutomations(task, previousPriority) {
  if (task.priority === previousPriority) return;
  const rules = await findMatchingRules(task.project_id, 'priority_changed', task.priority);
  for (const rule of rules) {
    const result = await executeAction(rule, task).catch((err) => `error: ${err.message}`);
    await logRun(rule.id, task.id, result);
  }
}
