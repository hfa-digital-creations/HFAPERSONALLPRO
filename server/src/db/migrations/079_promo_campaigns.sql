-- Customer segmentation (spec section 6) — clients.status already covers
-- lifecycle stage (lead/active/paused/churned); tags are a separate,
-- freeform axis (e.g. "vip", "salem-branch") an admin can filter
-- campaigns by without those tags meaning anything to the pipeline logic
-- that already reads status elsewhere.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_clients_tags ON clients USING GIN (tags);

-- Named promo_campaigns (not campaigns) deliberately — campaigns already
-- exists for content_items' Instagram/social-post planning (migration
-- 008), a different concept (content calendar, not a bulk send-out) that
-- this must not collide with or be confused for.
CREATE TABLE IF NOT EXISTS promo_campaigns (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(200) NOT NULL,
    message_body TEXT NOT NULL,
    media_object_key TEXT,
    media_mime_type VARCHAR(100),
    link_url TEXT,
    target_status VARCHAR(30),
    target_tags TEXT[] NOT NULL DEFAULT '{}',
    status VARCHAR(20) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'completed', 'failed')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    sent_at TIMESTAMPTZ
);

-- Per-recipient send tracking (spec: "campaign-based communication and
-- tracking") — lets a campaign detail view show exactly who got the
-- message, who failed and why, not just an aggregate count.
CREATE TABLE IF NOT EXISTS promo_campaign_recipients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id UUID NOT NULL REFERENCES promo_campaigns(id) ON DELETE CASCADE,
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
    error TEXT,
    sent_at TIMESTAMPTZ,
    UNIQUE (campaign_id, client_id)
);

CREATE INDEX IF NOT EXISTS idx_promo_campaigns_organization_id ON promo_campaigns(organization_id);
CREATE INDEX IF NOT EXISTS idx_promo_campaign_recipients_campaign_id ON promo_campaign_recipients(campaign_id);
