-- Native workflow automation (Automation menu): trigger -> conditions ->
-- ordered steps, built in-app instead of in the embedded n8n editor.
-- Steps can wait (delay), so a run is persisted and resumed by the
-- scheduler rather than held in memory.

CREATE TABLE IF NOT EXISTS workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(200) NOT NULL,
    description TEXT,
    trigger_type VARCHAR(20) NOT NULL CHECK (trigger_type IN ('event', 'schedule', 'manual')),
    trigger_event VARCHAR(60),
    -- {"frequency": "daily"|"weekly"|"hourly", "time": "09:00", "weekday": 1}
    schedule JSONB,
    -- [{"field": "client.status", "op": "equals", "value": "lead"}]
    conditions JSONB NOT NULL DEFAULT '[]',
    -- [{"type": "send_whatsapp", "config": {...}}]
    steps JSONB NOT NULL DEFAULT '[]',
    is_active BOOLEAN NOT NULL DEFAULT true,
    run_count INT NOT NULL DEFAULT 0,
    last_run_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_workflows_trigger ON workflows(organization_id, trigger_type, trigger_event) WHERE deleted_at IS NULL AND is_active;

CREATE TABLE IF NOT EXISTS workflow_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'running'
        CHECK (status IN ('running', 'waiting', 'completed', 'failed', 'skipped')),
    is_test BOOLEAN NOT NULL DEFAULT false,
    trigger_data JSONB NOT NULL DEFAULT '{}',
    -- enriched context + every step's output, so a resumed run picks up where it left off
    context JSONB NOT NULL DEFAULT '{}',
    current_step INT NOT NULL DEFAULT 0,
    resume_at TIMESTAMPTZ,
    log JSONB NOT NULL DEFAULT '[]',
    error TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_workflow_runs_workflow ON workflow_runs(workflow_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_workflow_runs_resume ON workflow_runs(resume_at) WHERE status = 'waiting';
