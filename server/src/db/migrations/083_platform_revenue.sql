-- Platform revenue (spec section 11) — money HFA OS itself collects
-- from organizations via subscription charges. Distinct from each
-- organization's own client revenue (that's the existing, per-org
-- Finance module's `payments`/`invoices` tables — a different business
-- entirely: what an org's clients pay the org, not what the org pays
-- the platform). One row per real Razorpay subscription.charged event.
CREATE TABLE IF NOT EXISTS platform_revenue (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL,
    plan_id UUID REFERENCES plans(id) ON DELETE SET NULL,
    amount NUMERIC(12, 2) NOT NULL,
    razorpay_payment_id TEXT UNIQUE,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_platform_revenue_organization_id ON platform_revenue(organization_id);
CREATE INDEX IF NOT EXISTS idx_platform_revenue_occurred_at ON platform_revenue(occurred_at);
