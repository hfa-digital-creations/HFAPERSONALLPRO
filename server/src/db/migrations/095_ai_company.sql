-- AI Company: an AI CEO that plans and assigns work to AI employees
-- (agents), which run it automatically within owner-set limits.

-- Every unit of work an AI employee does.
CREATE TABLE IF NOT EXISTS agent_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    agent VARCHAR(30) NOT NULL,             -- ceo, sales, account_manager, strategist, content, ads, accountant, engineer, video, qa
    type VARCHAR(40) NOT NULL,              -- what to do, e.g. nurture_leads, publish_content
    title TEXT NOT NULL,
    input JSONB NOT NULL DEFAULT '{}',
    output JSONB,
    summary TEXT,                           -- one plain line of what happened
    status VARCHAR(16) NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'done', 'failed', 'waiting_approval', 'skipped')),
    priority INT NOT NULL DEFAULT 5,        -- 1 = most urgent
    run_after TIMESTAMPTZ NOT NULL DEFAULT now(),
    attempts INT NOT NULL DEFAULT 0,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    created_by VARCHAR(20) NOT NULL DEFAULT 'ceo',   -- ceo | schedule | owner | agent
    dry_run BOOLEAN NOT NULL DEFAULT false,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_queue ON agent_tasks(status, priority, run_after);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_org ON agent_tasks(organization_id, created_at DESC);

-- Actions an agent wanted to take that went beyond the owner's limits.
CREATE TABLE IF NOT EXISTS ai_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    task_id UUID REFERENCES agent_tasks(id) ON DELETE CASCADE,
    agent VARCHAR(30) NOT NULL,
    kind VARCHAR(40) NOT NULL,
    summary TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}',
    status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    decided_by UUID REFERENCES users(id) ON DELETE SET NULL,
    decided_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_approvals_pending ON ai_approvals(organization_id, status);

-- Owner's switches and limits (one row per org; JSON so new limits need no migration).
CREATE TABLE IF NOT EXISTS ai_company_settings (
    organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT true,       -- master switch
    dry_run BOOLEAN NOT NULL DEFAULT false,      -- simulate outward actions only
    limits JSONB NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The CEO's daily brief / weekly review.
CREATE TABLE IF NOT EXISTS ceo_briefs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    kind VARCHAR(12) NOT NULL DEFAULT 'daily' CHECK (kind IN ('daily', 'weekly')),
    brief TEXT NOT NULL,
    state JSONB NOT NULL DEFAULT '{}',          -- the numbers it was based on
    tasks_created INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ceo_briefs_org ON ceo_briefs(organization_id, created_at DESC);

-- Client brand kit (colours, tone, language, rules) used by every creative agent.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS brand_kit JSONB;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;

-- Content publishing.
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS media_key TEXT;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS qa JSONB;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS publish_result JSONB;
