-- True CRM "deals" — distinct from a client's own lead/active/paused/churned
-- status (which describes the relationship) and distinct from a proposal
-- (which is a document). A deal is the sales-pipeline opportunity itself:
-- what's being pursued, at what value, at what stage, with what probability.
CREATE TABLE IF NOT EXISTS pipelines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    is_default BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pipeline_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pipeline_id UUID NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    probability_pct INT NOT NULL DEFAULT 0 CHECK (probability_pct BETWEEN 0 AND 100),
    is_won BOOLEAN NOT NULL DEFAULT false,
    is_lost BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS deals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    pipeline_id UUID NOT NULL REFERENCES pipelines(id) ON DELETE RESTRICT,
    stage_id UUID NOT NULL REFERENCES pipeline_stages(id) ON DELETE RESTRICT,
    title VARCHAR(200) NOT NULL,
    value NUMERIC(12, 2) NOT NULL DEFAULT 0,
    expected_close_date DATE,
    notes TEXT,
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_deals_pipeline_id ON deals(pipeline_id);
CREATE INDEX IF NOT EXISTS idx_deals_stage_id ON deals(stage_id);
CREATE INDEX IF NOT EXISTS idx_deals_client_id ON deals(client_id);
CREATE INDEX IF NOT EXISTS idx_pipeline_stages_pipeline_id ON pipeline_stages(pipeline_id);

-- Seed one default pipeline so the Deals board isn't empty-with-no-columns
-- on a fresh install — this is structural configuration, not demo data.
INSERT INTO pipelines (id, name, is_default)
SELECT gen_random_uuid(), 'Sales Pipeline', true
WHERE NOT EXISTS (SELECT 1 FROM pipelines);

INSERT INTO pipeline_stages (pipeline_id, name, sort_order, probability_pct, is_won, is_lost)
SELECT p.id, s.name, s.sort_order, s.probability_pct, s.is_won, s.is_lost
FROM pipelines p
CROSS JOIN (VALUES
    ('Qualification', 0, 10, false, false),
    ('Proposal Sent', 1, 35, false, false),
    ('Negotiation', 2, 65, false, false),
    ('Closed Won', 3, 100, true, false),
    ('Closed Lost', 4, 0, false, true)
) AS s(name, sort_order, probability_pct, is_won, is_lost)
WHERE p.is_default = true
AND NOT EXISTS (SELECT 1 FROM pipeline_stages WHERE pipeline_id = p.id);
