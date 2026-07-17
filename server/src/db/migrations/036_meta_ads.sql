-- Phase 47: Meta Ads Integration, part 1 — OAuth connect, webhook lead
-- capture, CRM auto-create. Leads become `clients` rows (status='lead'),
-- reusing the existing CRM pipeline/activity-timeline rather than building
-- a parallel lead-management system — meta_leads is the raw/audit copy of
-- what Meta actually sent, client_id links it to the CRM record it
-- created. campaign_name/ad_name are requested directly on the leadgen
-- object (Meta supports this without a full campaign sync) and stored
-- when Meta returns them; ad_set_name is not reliably available the same
-- way (confirmed via docs — only ad_set_id is consistently present) and
-- stays null until a later phase syncs the ad-set entities themselves.
CREATE TABLE IF NOT EXISTS meta_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    meta_user_id VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (meta_user_id)
);

-- One row per credential — the user-level long-lived token, plus one per
-- connected page's own (also long-lived once derived from a long-lived
-- user token) page access token. encrypted_token is never the raw value.
CREATE TABLE IF NOT EXISTS meta_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_account_id UUID NOT NULL REFERENCES meta_accounts(id) ON DELETE CASCADE,
    token_type VARCHAR(10) NOT NULL CHECK (token_type IN ('user', 'page')),
    page_id VARCHAR(50), -- Meta's page id, only set when token_type = 'page'
    encrypted_token TEXT NOT NULL,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Nullable parent — a personally-managed Page with no Business Manager
-- still connects fine without one of these.
CREATE TABLE IF NOT EXISTS meta_businesses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_account_id UUID NOT NULL REFERENCES meta_accounts(id) ON DELETE CASCADE,
    business_id VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (business_id)
);

CREATE TABLE IF NOT EXISTS meta_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_account_id UUID NOT NULL REFERENCES meta_accounts(id) ON DELETE CASCADE,
    business_id UUID REFERENCES meta_businesses(id) ON DELETE SET NULL,
    page_id VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    category VARCHAR(100),
    instagram_business_account_id VARCHAR(50),
    webhook_subscribed BOOLEAN NOT NULL DEFAULT false,
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (page_id)
);

-- Populated now for the connection wizard's account picker; full spend/
-- performance sync is a later phase.
CREATE TABLE IF NOT EXISTS meta_ad_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_account_id UUID NOT NULL REFERENCES meta_accounts(id) ON DELETE CASCADE,
    business_id UUID REFERENCES meta_businesses(id) ON DELETE SET NULL,
    ad_account_id VARCHAR(50) NOT NULL, -- Meta's "act_..." id
    name VARCHAR(150) NOT NULL,
    currency VARCHAR(10),
    timezone VARCHAR(50),
    status VARCHAR(20),
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (ad_account_id)
);

CREATE TABLE IF NOT EXISTS meta_lead_forms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    page_id UUID NOT NULL REFERENCES meta_pages(id) ON DELETE CASCADE,
    form_id VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    status VARCHAR(20),
    questions JSONB NOT NULL DEFAULT '[]'::jsonb,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (form_id)
);

CREATE TABLE IF NOT EXISTS meta_leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_lead_id VARCHAR(50) NOT NULL, -- the real dedup/idempotency key
    page_id UUID REFERENCES meta_pages(id) ON DELETE SET NULL,
    form_id UUID REFERENCES meta_lead_forms(id) ON DELETE SET NULL,
    campaign_id VARCHAR(50),
    campaign_name VARCHAR(150),
    ad_set_id VARCHAR(50),
    ad_set_name VARCHAR(150),
    ad_id VARCHAR(50),
    ad_name VARCHAR(150),
    full_name VARCHAR(150),
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    email VARCHAR(255),
    phone VARCHAR(30),
    city VARCHAR(100),
    state VARCHAR(100),
    country VARCHAR(100),
    zip_code VARCHAR(20),
    company VARCHAR(150),
    job_title VARCHAR(100),
    custom_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
    raw_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    created_time TIMESTAMPTZ,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (meta_lead_id)
);

-- Durability/audit log for inbound webhook deliveries — substitutes for a
-- real job queue (see server/src/services/automation.service.js's own
-- documented reasoning against BullMQ/Redis for this app's scale: insert
-- immediately so nothing is lost even if processing then fails, process
-- synchronously in the same request, mark failures here for a manual
-- retry rather than an auto-retry worker).
CREATE TABLE IF NOT EXISTS meta_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    object_type VARCHAR(20) NOT NULL,
    event_type VARCHAR(30) NOT NULL,
    payload JSONB NOT NULL,
    signature_valid BOOLEAN NOT NULL,
    processed BOOLEAN NOT NULL DEFAULT false,
    error TEXT,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS meta_sync_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_account_id UUID REFERENCES meta_accounts(id) ON DELETE SET NULL,
    sync_type VARCHAR(20) NOT NULL CHECK (sync_type IN ('connect', 'pages', 'ad_accounts', 'leads', 'manual')),
    status VARCHAR(20) NOT NULL CHECK (status IN ('success', 'failed', 'partial')),
    details TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    finished_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_meta_tokens_account ON meta_tokens(meta_account_id);
CREATE INDEX IF NOT EXISTS idx_meta_pages_account ON meta_pages(meta_account_id);
CREATE INDEX IF NOT EXISTS idx_meta_ad_accounts_account ON meta_ad_accounts(meta_account_id);
CREATE INDEX IF NOT EXISTS idx_meta_lead_forms_page ON meta_lead_forms(page_id);
CREATE INDEX IF NOT EXISTS idx_meta_leads_page ON meta_leads(page_id);
CREATE INDEX IF NOT EXISTS idx_meta_leads_client ON meta_leads(client_id);
CREATE INDEX IF NOT EXISTS idx_meta_leads_created_time ON meta_leads(created_time);
CREATE INDEX IF NOT EXISTS idx_meta_webhook_events_processed ON meta_webhook_events(processed);
CREATE INDEX IF NOT EXISTS idx_meta_sync_logs_account ON meta_sync_logs(meta_account_id);
