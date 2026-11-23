-- Self-repair: errors the app records about itself, and AI code-fix runs
-- (Claude Code, headless) that an admin approves by voice/chat or in
-- Settings → System health.

CREATE TABLE IF NOT EXISTS app_errors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fingerprint VARCHAR(64) NOT NULL UNIQUE,  -- same error = same row, counted
    source VARCHAR(10) NOT NULL CHECK (source IN ('server', 'client', 'job')),
    message TEXT NOT NULL,
    stack TEXT,
    context JSONB NOT NULL DEFAULT '{}',      -- route, method, url, job name…
    count INT NOT NULL DEFAULT 1,
    status VARCHAR(10) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fixing', 'fixed', 'ignored')),
    first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
    announced_at TIMESTAMPTZ                  -- last time the voice assistant told someone about it
);
CREATE INDEX IF NOT EXISTS idx_app_errors_open ON app_errors(status, last_seen DESC);

CREATE TABLE IF NOT EXISTS code_fix_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    error_id UUID REFERENCES app_errors(id) ON DELETE SET NULL,
    requested_by UUID REFERENCES users(id) ON DELETE SET NULL,
    instruction TEXT,                          -- the error, or a free-text problem description
    status VARCHAR(12) NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'succeeded', 'failed', 'reverted')),
    summary TEXT,                              -- Claude's plain-language explanation
    files_changed JSONB NOT NULL DEFAULT '[]',
    checks JSONB NOT NULL DEFAULT '[]',        -- verification results
    backup_dir TEXT,
    cost_usd NUMERIC(10, 4),
    log TEXT,
    announced BOOLEAN NOT NULL DEFAULT false,  -- result told to the user?
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_code_fix_runs_started ON code_fix_runs(started_at DESC);
