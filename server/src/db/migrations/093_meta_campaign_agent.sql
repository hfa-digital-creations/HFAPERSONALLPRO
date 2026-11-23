-- AI Campaign Agent (CRM → Meta Ads → Campaign Manager): a brief →
-- strategy + questions → answers (+ uploaded photos) → full plan with
-- generated posters → published campaign → report.
CREATE TABLE IF NOT EXISTS meta_campaign_drafts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    ad_account_id VARCHAR(40) NOT NULL,
    brief TEXT NOT NULL,
    -- analyzing -> questions -> planning -> ready -> publishing -> published (or failed)
    status VARCHAR(20) NOT NULL DEFAULT 'analyzing'
        CHECK (status IN ('analyzing', 'questions', 'planning', 'ready', 'publishing', 'published', 'failed')),
    progress TEXT,
    error TEXT,
    strategy JSONB,            -- recommended objective + reasoning
    questions JSONB NOT NULL DEFAULT '[]',
    answers JSONB NOT NULL DEFAULT '{}',
    plan JSONB,                -- full campaign plan (audience, budget, ads…)
    creatives JSONB NOT NULL DEFAULT '[]',  -- [{key, source: upload|generated, variant}]
    result JSONB,              -- Meta ids after publishing
    report TEXT,               -- markdown "what I did" report
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_meta_campaign_drafts_org ON meta_campaign_drafts(organization_id, created_at DESC);
