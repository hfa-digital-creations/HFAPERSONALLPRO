-- Subscription plans, vouchers, and per-organization subscription state
-- — the data model behind the super admin's "fix prices / custom plans /
-- vouchers / free trial" tooling, plus the fields real Razorpay
-- Subscriptions billing needs (razorpay_plan_id / customer / subscription
-- ids). A plan's price/features are entirely super-admin-authored; there
-- is deliberately no seeded default plan here so this rolls out empty
-- rather than opinionated.
CREATE TABLE IF NOT EXISTS plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    price NUMERIC(12,2) NOT NULL DEFAULT 0,
    billing_interval VARCHAR(20) NOT NULL DEFAULT 'monthly' CHECK (billing_interval IN ('monthly', 'yearly')),
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    -- Set once this plan is pushed to Razorpay (razorpayPayments.service.js
    -- #createRazorpayPlan) — null until then, since a plan can be authored
    -- locally (price/features) before ever being billed for real.
    razorpay_plan_id TEXT,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Which of config/features.js's FEATURE_KEYS this plan unlocks — no row
-- for a key means it's not included. Deliberately module-level (matching
-- the existing per-user feature-toggle grain), not the finer
-- resource.action permission grid, to stay one consistent locking
-- mechanism across the app rather than two.
CREATE TABLE IF NOT EXISTS plan_features (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id UUID NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    feature_key VARCHAR(50) NOT NULL,
    UNIQUE (plan_id, feature_key)
);

-- An organization's current subscription state. Deliberately columns on
-- organizations (not a separate history table) — only the current state
-- drives feature-locking; past plan changes aren't something this app
-- needs to report on yet.
ALTER TABLE organizations
    ADD COLUMN IF NOT EXISTS plan_id UUID REFERENCES plans(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS subscription_status VARCHAR(20) NOT NULL DEFAULT 'none'
        CHECK (subscription_status IN ('none', 'trialing', 'active', 'past_due', 'cancelled')),
    ADD COLUMN IF NOT EXISTS trial_ends_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS razorpay_customer_id TEXT,
    ADD COLUMN IF NOT EXISTS razorpay_subscription_id TEXT,
    ADD COLUMN IF NOT EXISTS subscription_checkout_url TEXT;

-- Voucher codes are always HFA-prefixed (enforced here, not just in the
-- generator, so a manually-inserted row can never violate the
-- convention). discount_type governs how discount_value is interpreted:
-- percentage (0-100 off the plan price), fixed_amount (flat rupees off),
-- or free_trial_days (extends/grants a trial by N days instead of
-- discounting a paid charge).
CREATE TABLE IF NOT EXISTS vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(40) NOT NULL UNIQUE CHECK (code LIKE 'HFA%'),
    discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('percentage', 'fixed_amount', 'free_trial_days')),
    discount_value NUMERIC(12,2) NOT NULL,
    plan_id UUID REFERENCES plans(id) ON DELETE SET NULL,
    max_redemptions INT,
    times_redeemed INT NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS voucher_redemptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voucher_id UUID NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    redeemed_by UUID REFERENCES users(id) ON DELETE SET NULL,
    redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (voucher_id, organization_id)
);

CREATE INDEX IF NOT EXISTS idx_plan_features_plan ON plan_features(plan_id);
CREATE INDEX IF NOT EXISTS idx_organizations_plan ON organizations(plan_id);
CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_org ON voucher_redemptions(organization_id);
