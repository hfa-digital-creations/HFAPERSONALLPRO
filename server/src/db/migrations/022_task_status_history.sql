-- The missing piece Phase 20 deferred the burndown chart on: a real log
-- of when a task's status changed, so "remaining points on day N" can be
-- computed honestly instead of approximated from updated_at (which
-- changes on any field edit, not just a status transition).
CREATE TABLE IF NOT EXISTS task_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
    from_status VARCHAR(30),
    to_status VARCHAR(30) NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_status_history_task_id ON task_status_history(task_id);
