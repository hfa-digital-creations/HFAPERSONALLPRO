-- Phase 49: lead distribution & routing rules + a shared audit log for
-- both routing decisions and duplicate-match hits. Rules are flat
-- single-condition "when X, assign via Y" rows (match_type/match_value/
-- assignment_method/user_pool/priority) — an admin composes their own
-- "custom rules" from these primitives, not a generic AND/OR
-- condition-builder DSL (automation_rules from Phase 17 never had one
-- either, and there's no precedent for it in this app).
--
-- user_pool is a JSONB array of users.id, not a join table: every JSONB
-- column already in this schema (meta_lead_forms.questions,
-- meta_leads.custom_fields/raw_payload) is exactly this "small blob
-- always read/written whole with its parent row" shape, and this app
-- has zero join-table precedent even for similar concepts (task
-- assignment is a single assignee_id FK, not a join table).
--
-- match_value is matched against meta_leads.campaign_id/city/state, NOT
-- clients — clients has no city/state columns (002_crm_projects.sql /
-- 010_crm_enhancements.sql), so meta_leads is the only table with
-- structured location data available at ingestion time.
CREATE TABLE IF NOT EXISTS meta_routing_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(200) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    priority INT NOT NULL DEFAULT 100, -- lower runs first; ties broken by created_at ASC
    match_type VARCHAR(20) NOT NULL DEFAULT 'all' CHECK (match_type IN ('all', 'campaign', 'city', 'state')),
    match_value VARCHAR(150), -- meta_leads.campaign_id / city / state; NULL when match_type='all'
    assignment_method VARCHAR(20) NOT NULL CHECK (assignment_method IN ('fixed_user', 'round_robin', 'workload')),
    user_pool JSONB NOT NULL DEFAULT '[]'::jsonb, -- array of users.id uuid strings; fixed_user uses pool[0]
    last_assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL, -- round_robin rotation pointer
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_routing_rules_active_priority ON meta_routing_rules(is_active, priority);

-- One audit table for both routing decisions and duplicate-match hits,
-- so the admin "Recent Assignments & Duplicates" view reads from one
-- place. event_type distinguishes rows; irrelevant columns stay NULL.
CREATE TABLE IF NOT EXISTS meta_lead_routing_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_lead_id UUID NOT NULL REFERENCES meta_leads(id) ON DELETE CASCADE,
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    event_type VARCHAR(20) NOT NULL CHECK (event_type IN ('assigned', 'unassigned', 'duplicate')),
    rule_id UUID REFERENCES meta_routing_rules(id) ON DELETE SET NULL, -- NULL for 'duplicate' and no-match 'unassigned' rows
    assigned_user_id UUID REFERENCES users(id) ON DELETE SET NULL, -- set only when event_type='assigned'
    duplicate_match_field VARCHAR(20) CHECK (duplicate_match_field IN ('email', 'phone', 'both')), -- set only when event_type='duplicate'
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_lead_routing_log_lead ON meta_lead_routing_log(meta_lead_id);
CREATE INDEX IF NOT EXISTS idx_meta_lead_routing_log_created ON meta_lead_routing_log(created_at DESC);
