-- AI Sales Caller: a Tamil-first realtime voice agent that talks to a
-- client, works out their requirement and moves them toward a quotation
-- and payment (reusing the WhatsApp sales agent's tools). Calls reach the
-- client today as a web-call link; phone (Exotel/Twilio) plugs in later.

CREATE TABLE IF NOT EXISTS sales_caller_settings (
    organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    agent_name VARCHAR(60) NOT NULL DEFAULT 'Priya',
    voice VARCHAR(40) NOT NULL DEFAULT 'Kore',
    language VARCHAR(10) NOT NULL DEFAULT 'ta' CHECK (language IN ('ta', 'en', 'auto')),
    -- Offers, USPs, proof points the agent should lean on. Facts only:
    -- the agent is told never to go beyond what's written here.
    pitch_notes TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sales_calls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    -- practice: an admin plays the client; tools are simulated, nothing is written.
    -- web_link: a real client joins from a link.
    mode VARCHAR(20) NOT NULL CHECK (mode IN ('practice', 'web_link')),
    link_token VARCHAR(64) NOT NULL UNIQUE,
    objective TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'in_progress', 'completed', 'failed')),
    transcript JSONB NOT NULL DEFAULT '[]',
    summary TEXT,
    outcome VARCHAR(30) CHECK (outcome IN ('converted', 'quotation_sent', 'interested', 'callback', 'not_interested', 'no_conversation')),
    interest_score INT,
    next_step TEXT,
    started_at TIMESTAMPTZ,
    ended_at TIMESTAMPTZ,
    duration_seconds INT,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_calls_org ON sales_calls(organization_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_calls_client ON sales_calls(client_id);
