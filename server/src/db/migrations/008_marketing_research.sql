CREATE TABLE IF NOT EXISTS campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    platform VARCHAR(30) NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram', 'facebook', 'linkedin', 'google', 'general')),
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'paused', 'completed')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS content_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    platform VARCHAR(30) NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram', 'facebook', 'linkedin', 'google', 'general')),
    topic VARCHAR(200) NOT NULL,
    hook TEXT,
    caption TEXT,
    hashtags TEXT,
    suggested_posting_time VARCHAR(100),
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'posted')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Research reports are only ever populated when a live search provider
-- (TAVILY_API_KEY etc.) is configured — see server/src/services/research.service.js.
-- Without one, the API returns an explanatory message instead of writing a
-- fabricated row here, so this table never silently holds hallucinated
-- "research" a user could mistake for real competitive intelligence.
CREATE TABLE IF NOT EXISTS research_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    topic VARCHAR(200) NOT NULL,
    summary TEXT NOT NULL,
    sources JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_content_items_campaign_id ON content_items(campaign_id);
CREATE INDEX IF NOT EXISTS idx_content_items_client_id ON content_items(client_id);
