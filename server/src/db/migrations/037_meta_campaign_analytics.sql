-- Phase 48: campaign sync + Campaign Analytics dashboard. Entity metadata
-- (campaigns/ad sets/ads) is synced at all three levels so the dashboard
-- can drill down and so meta_leads.ad_set_name (always null since Phase
-- 47 — Meta doesn't return it directly on the leadgen object) can finally
-- be backfilled. Daily *performance* is captured at campaign granularity
-- only — ad-set/ad-level daily insight rows would multiply row volume
-- 10-50x for a single-tenant app whose dashboard only needs "how is this
-- campaign doing," and per-ad-set/ad-level lead counts already come free
-- from meta_leads.ad_set_id/ad_id without needing per-ad-set/ad spend
-- history.
CREATE TABLE IF NOT EXISTS meta_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ad_account_id UUID NOT NULL REFERENCES meta_ad_accounts(id) ON DELETE CASCADE,
    campaign_id VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    status VARCHAR(20),
    objective VARCHAR(50),
    buying_type VARCHAR(20),
    -- Stored exactly as Meta returns them — informational display only,
    -- never used in a spend calculation. Meta returns budgets in the ad
    -- account currency's minor unit (e.g. cents) but insights.spend in
    -- major units — mixing them in a calculation would be wrong by 100x.
    daily_budget NUMERIC(14,2),
    lifetime_budget NUMERIC(14,2),
    start_time TIMESTAMPTZ,
    stop_time TIMESTAMPTZ,
    created_time TIMESTAMPTZ,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campaign_id)
);

CREATE TABLE IF NOT EXISTS meta_ad_sets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES meta_campaigns(id) ON DELETE CASCADE,
    ad_set_id VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    status VARCHAR(20),
    daily_budget NUMERIC(14,2),
    lifetime_budget NUMERIC(14,2),
    optimization_goal VARCHAR(50),
    billing_event VARCHAR(50),
    start_time TIMESTAMPTZ,
    end_time TIMESTAMPTZ,
    created_time TIMESTAMPTZ,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (ad_set_id)
);

-- campaign_id is denormalized here (in addition to the real parent
-- ad_set_id) purely so the meta_leads.ad_set_name backfill and any future
-- ad-level filtering don't need a join through meta_ad_sets.
CREATE TABLE IF NOT EXISTS meta_ads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ad_set_id UUID NOT NULL REFERENCES meta_ad_sets(id) ON DELETE CASCADE,
    campaign_id UUID NOT NULL REFERENCES meta_campaigns(id) ON DELETE CASCADE,
    ad_id VARCHAR(50) NOT NULL,
    name VARCHAR(150) NOT NULL,
    status VARCHAR(20),
    created_time TIMESTAMPTZ,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (ad_id)
);

-- One row per campaign per day. CTR/CPC/CPM/CPL are intentionally NOT
-- stored — they're cheap ratios of these four raw numbers, and storing
-- them risks drift from the raw numbers or a wrong average-of-averages
-- when aggregating over a date range. Always derived at query time in
-- metaCampaigns.controller.js.
CREATE TABLE IF NOT EXISTS meta_campaign_insights (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES meta_campaigns(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    spend NUMERIC(14,2) NOT NULL DEFAULT 0,
    impressions BIGINT NOT NULL DEFAULT 0,
    reach BIGINT NOT NULL DEFAULT 0,
    clicks BIGINT NOT NULL DEFAULT 0,
    synced_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campaign_id, date)
);

CREATE INDEX IF NOT EXISTS idx_meta_campaigns_ad_account ON meta_campaigns(ad_account_id);
CREATE INDEX IF NOT EXISTS idx_meta_ad_sets_campaign ON meta_ad_sets(campaign_id);
CREATE INDEX IF NOT EXISTS idx_meta_ads_ad_set ON meta_ads(ad_set_id);
CREATE INDEX IF NOT EXISTS idx_meta_ads_campaign ON meta_ads(campaign_id);
CREATE INDEX IF NOT EXISTS idx_meta_campaign_insights_date ON meta_campaign_insights(date);

-- 'campaigns' is a new manual-sync type alongside the existing ones —
-- same DROP/ADD CONSTRAINT pattern used in 027_hr_org_structure.sql.
ALTER TABLE meta_sync_logs DROP CONSTRAINT IF EXISTS meta_sync_logs_sync_type_check;
ALTER TABLE meta_sync_logs ADD CONSTRAINT meta_sync_logs_sync_type_check
    CHECK (sync_type IN ('connect', 'pages', 'ad_accounts', 'leads', 'manual', 'campaigns'));
