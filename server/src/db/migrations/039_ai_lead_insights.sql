-- Phase 50: AI Lead Insights — on-demand Gemini-generated scoring/
-- routing/messaging aids layered on the existing clients table. Flat
-- columns, not a JSONB blob, to match this table's existing
-- all-flat-column convention (002_crm_projects.sql / 010_crm_enhancements.sql)
-- and so each value can carry its own CHECK bound (score/probability
-- 0-100, follow-up-hours 1-720) rather than trusting an opaque blob.
-- Generated only when a user explicitly requests it from
-- ClientDetailPage (POST /clients/:id/ai-insights) — never from
-- metaLeads.service.js's ingestLead() on webhook arrival, per this
-- app's established no-eager-AI-calls precedent (036_meta_ads.sql).
ALTER TABLE clients
    ADD COLUMN ai_lead_score SMALLINT CHECK (ai_lead_score BETWEEN 0 AND 100),
    ADD COLUMN ai_conversion_probability SMALLINT CHECK (ai_conversion_probability BETWEEN 0 AND 100),
    ADD COLUMN ai_summary TEXT,
    ADD COLUMN ai_recommended_owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    ADD COLUMN ai_recommended_owner_reason TEXT,
    ADD COLUMN ai_follow_up_hours SMALLINT CHECK (ai_follow_up_hours BETWEEN 1 AND 720),
    ADD COLUMN ai_follow_up_reason TEXT,
    ADD COLUMN ai_recommended_follow_up_at TIMESTAMPTZ, -- server-computed: now() + ai_follow_up_hours, never a Gemini-provided date
    ADD COLUMN ai_first_message TEXT,
    ADD COLUMN ai_insights_generated_at TIMESTAMPTZ; -- NULL = never generated, drives the empty state
