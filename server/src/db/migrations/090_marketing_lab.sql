-- Marketing Strategy Lab + calendar + organization scoping.

-- content_items were never organization-scoped (every org saw every
-- org's content). Backfill from the author / client.
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS scheduled_for DATE;
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS format VARCHAR(40);
ALTER TABLE content_items ADD COLUMN IF NOT EXISTS plan_id UUID;
UPDATE content_items ci SET organization_id = c.organization_id FROM clients c WHERE ci.client_id = c.id AND ci.organization_id IS NULL;
UPDATE content_items ci SET organization_id = u.organization_id FROM users u WHERE ci.created_by = u.id AND ci.organization_id IS NULL;
UPDATE content_items SET organization_id = (SELECT id FROM organizations LIMIT 1)
WHERE organization_id IS NULL AND (SELECT count(*) FROM organizations) = 1;
CREATE INDEX IF NOT EXISTS idx_content_items_org_date ON content_items(organization_id, scheduled_for);

CREATE TABLE IF NOT EXISTS marketing_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    research_project_id UUID REFERENCES research_projects(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    inputs JSONB NOT NULL DEFAULT '{}',
    status VARCHAR(20) NOT NULL DEFAULT 'generating' CHECK (status IN ('generating', 'ready', 'failed')),
    progress TEXT,
    error TEXT,
    plan TEXT,                       -- markdown strategy
    calendar JSONB NOT NULL DEFAULT '[]',  -- [{day, platform, format, pillar, topic, hook}]
    kpis JSONB NOT NULL DEFAULT '[]',
    sources JSONB NOT NULL DEFAULT '[]',
    live_search BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_marketing_plans_org ON marketing_plans(organization_id, created_at DESC) WHERE deleted_at IS NULL;
