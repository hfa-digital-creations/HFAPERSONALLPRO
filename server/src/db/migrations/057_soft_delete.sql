-- Global soft-delete: every "delete" in the app becomes a move to Trash
-- instead of a real DELETE, so it can be restored or permanently removed
-- later from a dedicated Trash page. NULL means "not deleted" (the
-- overwhelmingly common case), so every existing list/get query only
-- needs one added `WHERE deleted_at IS NULL` clause, and the Trash
-- page's own query is `WHERE deleted_at IS NOT NULL` per table.
--
-- Deliberately NOT applied to: task_dependencies (an edge between two
-- tasks, not a standalone record — deleting one is just untangling a
-- link), project_chat_messages (an ephemeral conversation thread, not
-- something users expect to "restore" from a trash bin), conversations
-- (AI chat history already has its own delete semantics in
-- memory.service.js — cascades messages, preserves long-term memory via
-- SET NULL — a different, deliberate design already in place), and
-- whatsapp_web_accounts (a live connection/session, not a data record —
-- "restoring" a disconnected WhatsApp account doesn't mean anything;
-- reconnecting means scanning a QR code again, not undoing a delete).
ALTER TABLE clients ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE expenses ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE employees ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE leaves ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE payroll_runs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE employee_goals ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE holidays ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE employee_documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE research_reports ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE epics ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE sprints ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE automation_rules ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE project_docs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE meta_routing_rules ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Partial indexes on the hot path (every existing list/get query now
-- filters WHERE deleted_at IS NULL) — cheap to maintain since deletions
-- are rare relative to reads, and keeps those queries fast as tables grow.
CREATE INDEX IF NOT EXISTS idx_clients_not_deleted ON clients (id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_deals_not_deleted ON deals (id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_projects_not_deleted ON projects (id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_not_deleted ON tasks (id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_invoices_not_deleted ON invoices (id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_proposals_not_deleted ON proposals (id) WHERE deleted_at IS NULL;
