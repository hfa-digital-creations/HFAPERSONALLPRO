import { query } from '../config/db.js';
import { deleteObject } from './storage.service.js';

// How long a soft-deleted row sits in Trash before purgeExpiredTrash()
// (server/src/scheduler/jobs/purgeExpiredTrash.job.js, runs daily) removes
// it for good. Surfaced in every delete confirmation popup's copy too —
// keep both in sync if this ever changes.
export const TRASH_RETENTION_DAYS = 30;

// One registry entry per soft-deletable entity — the single place that
// knows the table, how to label a row for the Trash list (a plain SQL
// expression, evaluated server-side so it works regardless of which
// columns actually hold data), and what file cleanup (if any) has to
// happen before a PERMANENT delete. Every existing per-entity delete
// controller now calls softDelete(entityType, id) instead of running its
// own `DELETE FROM` — see server/src/db/migrations/057_soft_delete.sql
// for which tables/entities this deliberately does and doesn't cover.
const REGISTRY = {
  client: { table: 'clients', label: 'name' },
  deal: { table: 'deals', label: 'title' },
  project: { table: 'projects', label: 'name' },
  task: {
    table: 'tasks',
    label: 'title',
    // Subtasks cascade-delete via FK (task_attachments too), but the
    // attachment files themselves live outside Postgres in MinIO — same
    // cleanup projects.controller.js#deleteTaskRecord used to do inline
    // before soft-delete existed, just deferred to permanent delete now
    // so a restored task keeps its attachments.
    beforePermanentDelete: async (row) => {
      const { rows: attachments } = await query(
        `SELECT object_key FROM task_attachments WHERE task_id = $1
         UNION SELECT object_key FROM task_attachments WHERE task_id IN (SELECT id FROM tasks WHERE parent_task_id = $1)`,
        [row.id]
      );
      await Promise.all(attachments.map((a) => deleteObject(a.object_key)));
    },
  },
  invoice: {
    table: 'invoices',
    label: 'invoice_number',
    beforePermanentDelete: async (row) => {
      if (row.pdf_path) await deleteObject(row.pdf_path).catch(() => {});
    },
  },
  proposal: {
    table: 'proposals',
    label: 'title',
    beforePermanentDelete: async (row) => {
      await Promise.all([
        row.pdf_path ? deleteObject(row.pdf_path).catch(() => {}) : null,
        row.docx_path ? deleteObject(row.docx_path).catch(() => {}) : null,
      ]);
    },
  },
  expense: { table: 'expenses', label: 'description' },
  document: {
    table: 'documents',
    label: 'title',
    // file_path is the only one of this registry's file-bearing tables
    // where the object might not exist (some documents rows are
    // metadata-only, e.g. a 'note' kind) — deleteObject on a
    // never-uploaded path would just 404 pointlessly.
    beforePermanentDelete: async (row) => {
      if (row.file_path) await deleteObject(row.file_path).catch(() => {});
    },
  },
  employee: {
    table: 'employees',
    label: 'name',
    // attendance/leaves/payslips/employee_documents/employee_events all
    // cascade via FK (employee_id ON DELETE CASCADE) once the real
    // DELETE fires — but payslip PDFs, the offer letter, and uploaded
    // documents live in MinIO and need explicit cleanup first, same as
    // hr.controller.js#deleteEmployee used to do inline before
    // soft-delete existed.
    beforePermanentDelete: async (row) => {
      const [{ rows: payslips }, { rows: docs }] = await Promise.all([
        query('SELECT pdf_path FROM payslips WHERE employee_id = $1', [row.id]),
        query('SELECT object_key FROM employee_documents WHERE employee_id = $1', [row.id]),
      ]);
      await Promise.all([
        deleteObject(`hr/offer-${row.id}.pdf`).catch(() => {}),
        ...payslips.map((p) => deleteObject(p.pdf_path).catch(() => {})),
        ...docs.map((d) => deleteObject(d.object_key).catch(() => {})),
      ]);
    },
  },
  leave: { table: 'leaves', label: `COALESCE(reason, 'Leave request')` },
  payroll_run: {
    table: 'payroll_runs',
    label: `'Payroll ' || period_month || '/' || period_year`,
    beforePermanentDelete: async (row) => {
      const { rows: payslips } = await query('SELECT pdf_path FROM payslips WHERE payroll_run_id = $1', [row.id]);
      await Promise.all(payslips.map((p) => deleteObject(p.pdf_path).catch(() => {})));
    },
  },
  employee_goal: { table: 'employee_goals', label: 'title' },
  holiday: { table: 'holidays', label: 'name' },
  employee_document: {
    table: 'employee_documents',
    label: 'file_name',
    beforePermanentDelete: async (row) => {
      await deleteObject(row.object_key).catch(() => {});
    },
  },
  support_ticket: { table: 'support_tickets', label: 'subject' },
  content_item: { table: 'content_items', label: 'topic' },
  research_report: { table: 'research_reports', label: 'topic' },
  epic: { table: 'epics', label: 'title' },
  sprint: { table: 'sprints', label: 'name' },
  automation_rule: { table: 'automation_rules', label: 'name' },
  project_doc: {
    table: 'project_docs',
    label: 'title',
    // The doc's own linked knowledge-base entry (project_docs
    // .knowledge_document_id -> documents, re-indexed on every save) is
    // deliberately left live/searchable while just soft-deleted — same
    // "cleanup deferred to permanent delete" posture as every other
    // file/derived-record cleanup in this registry, just for a DB row
    // instead of a MinIO object.
    beforePermanentDelete: async (row) => {
      if (!row.knowledge_document_id) return;
      await query('DELETE FROM knowledge_chunks WHERE document_id = $1', [row.knowledge_document_id]);
      await query('DELETE FROM documents WHERE id = $1', [row.knowledge_document_id]);
    },
  },
  time_entry: { table: 'time_entries', label: `COALESCE(note, 'Time entry')` },
  meta_routing_rule: { table: 'meta_routing_rules', label: 'name' },
};

export function isValidEntityType(entityType) {
  return Object.prototype.hasOwnProperty.call(REGISTRY, entityType);
}

// Called by each entity's own delete controller in place of a hard
// DELETE. WHERE deleted_at IS NULL guards against re-soft-deleting an
// already-trashed row (harmless, but keeps deleted_at as the original
// deletion time instead of getting bumped forward on a double click).
export async function softDelete(entityType, id) {
  const entry = REGISTRY[entityType];
  if (!entry) throw new Error(`Unknown trash entity type "${entityType}"`);
  const { rows } = await query(
    `UPDATE ${entry.table} SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL RETURNING *`,
    [id]
  );
  return rows[0] || null;
}

export async function restoreFromTrash(entityType, id) {
  const entry = REGISTRY[entityType];
  if (!entry) throw new Error(`Unknown trash entity type "${entityType}"`);
  const { rows } = await query(
    `UPDATE ${entry.table} SET deleted_at = NULL WHERE id = $1 AND deleted_at IS NOT NULL RETURNING *`,
    [id]
  );
  return rows[0] || null;
}

export async function permanentlyDelete(entityType, id) {
  const entry = REGISTRY[entityType];
  if (!entry) throw new Error(`Unknown trash entity type "${entityType}"`);
  const { rows } = await query(`SELECT * FROM ${entry.table} WHERE id = $1 AND deleted_at IS NOT NULL`, [id]);
  const row = rows[0];
  if (!row) return false;
  if (entry.beforePermanentDelete) await entry.beforePermanentDelete(row);
  await query(`DELETE FROM ${entry.table} WHERE id = $1`, [id]);
  return true;
}

// Called daily by the scheduler (server/src/scheduler/jobs/purgeExpiredTrash.job.js).
// Reuses permanentlyDelete() per row (not a raw bulk DELETE) so every
// entity's beforePermanentDelete file/derived-record cleanup still runs —
// an auto-purged invoice's PDF or a project doc's knowledge-base entry
// must be cleaned up exactly the same way a manual "Delete permanently"
// click from the Trash page would.
export async function purgeExpiredTrash() {
  const counts = {};
  let total = 0;
  for (const [entityType, entry] of Object.entries(REGISTRY)) {
    const { rows } = await query(
      `SELECT id FROM ${entry.table} WHERE deleted_at IS NOT NULL AND deleted_at < now() - interval '${TRASH_RETENTION_DAYS} days'`
    );
    if (rows.length === 0) continue;
    for (const row of rows) {
      await permanentlyDelete(entityType, row.id);
    }
    counts[entityType] = rows.length;
    total += rows.length;
  }
  return total > 0 ? { purged: total, byType: counts } : null;
}

// One query per registered entity, merged and sorted in JS rather than a
// giant SQL UNION — each table's label expression and column set differs
// enough (and this app's data volume is small enough) that a per-table
// query is far simpler to read, extend, and debug than dynamic UNION SQL.
export async function listTrash() {
  const results = await Promise.all(
    Object.entries(REGISTRY).map(async ([entityType, entry]) => {
      const { rows } = await query(
        `SELECT id, (${entry.label}) AS label, deleted_at FROM ${entry.table} WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC`
      );
      return rows.map((r) => ({ entityType, id: r.id, label: r.label || '(untitled)', deletedAt: r.deleted_at }));
    })
  );
  return results.flat().sort((a, b) => new Date(b.deletedAt) - new Date(a.deletedAt));
}
