-- Simple trigger -> action automation for tasks, the "when X happens, do Y"
-- rules from the Work OS spec. Deliberately not a React Flow visual
-- builder with arbitrary multi-step chains — a flat one-trigger/one-action
-- rule per row, matching what the app can actually execute for real
-- (notify, re-prioritize, re-status, add a checklist item) rather than a
-- generic workflow DSL with nothing real behind most of its nodes.
CREATE TABLE IF NOT EXISTS automation_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID REFERENCES projects(id) ON DELETE CASCADE, -- NULL = applies to every project
    name VARCHAR(200) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    trigger_type VARCHAR(30) NOT NULL CHECK (trigger_type IN ('task_created', 'status_changed', 'priority_changed')),
    trigger_value VARCHAR(50),
    action_type VARCHAR(30) NOT NULL CHECK (action_type IN ('notify_assignee', 'set_priority', 'set_status', 'add_checklist_item')),
    action_value VARCHAR(200),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS automation_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_id UUID NOT NULL REFERENCES automation_rules(id) ON DELETE CASCADE,
    task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,
    result TEXT NOT NULL,
    ran_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_rules_project_id ON automation_rules(project_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_rule_id ON automation_runs(rule_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_task_id ON automation_runs(task_id);
