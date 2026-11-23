-- Research Studio: a client requirement (audio / website / text) ->
-- requirement analysis -> competitor analysis -> (on request) script
-- questions -> a finished script. One row per client brief.
CREATE TABLE IF NOT EXISTS research_projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    input_type VARCHAR(10) NOT NULL CHECK (input_type IN ('text', 'url', 'audio')),
    input_text TEXT,
    input_url TEXT,
    competitor_urls TEXT[] NOT NULL DEFAULT '{}',
    -- analyzing -> competitors_ready -> questions_ready -> writing -> script_ready (or failed)
    status VARCHAR(20) NOT NULL DEFAULT 'analyzing'
        CHECK (status IN ('analyzing', 'competitors_ready', 'questions_ready', 'writing', 'script_ready', 'failed')),
    progress TEXT,
    error TEXT,
    requirement JSONB,          -- structured requirement analysis
    competitor_report TEXT,     -- markdown
    competitors JSONB NOT NULL DEFAULT '[]',
    sources JSONB NOT NULL DEFAULT '[]',
    live_search BOOLEAN NOT NULL DEFAULT false,
    script_language VARCHAR(30),
    script_type VARCHAR(40),
    script_plan TEXT,           -- shown before questions: what the script will be
    script_questions JSONB NOT NULL DEFAULT '[]',  -- [{id, question, options[], answer}]
    script TEXT,                -- markdown
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_research_projects_org ON research_projects(organization_id, created_at DESC) WHERE deleted_at IS NULL;

-- Research reports were never organization-scoped: every org saw every
-- org's reports. Backfill from the author's organization.
ALTER TABLE research_reports ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
UPDATE research_reports r SET organization_id = u.organization_id
FROM users u WHERE r.created_by = u.id AND r.organization_id IS NULL;
UPDATE research_reports SET organization_id = (SELECT id FROM organizations LIMIT 1)
WHERE organization_id IS NULL AND (SELECT count(*) FROM organizations) = 1;
