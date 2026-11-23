-- Per-organization chatbot credit system (spec section 10). The
-- chatbot itself is already fully organization-isolated (org-scoped
-- knowledge base + org-scoped WhatsApp AI, built earlier) — this adds
-- only the missing piece: Super Admin-controlled usage credits.
--
-- chatbot_credits_unlimited defaults true so every existing organization
-- stays fully unrestricted (same backward-compatible "no plan = no
-- restriction" stance the plans/subscriptions system already
-- established) — a Super Admin opts an org INTO metering explicitly.
ALTER TABLE organizations
    ADD COLUMN IF NOT EXISTS chatbot_credits_unlimited BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS chatbot_credits_remaining INT NOT NULL DEFAULT 0;

-- Custom pricing per organization's chatbot usage (spec: "support custom
-- pricing based on each organization's chatbot requirements and usage")
-- — a plan's default credit grant, separate from price/billing_interval
-- which already exist on plans.
ALTER TABLE plans ADD COLUMN IF NOT EXISTS chatbot_credits_included INT;

-- Usage log — one row per AI-generated WhatsApp reply that actually
-- consumed a credit, for the Super Admin's usage reporting.
CREATE TABLE IF NOT EXISTS chatbot_credit_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    chat_id UUID REFERENCES whatsapp_web_chats(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chatbot_credit_usage_org ON chatbot_credit_usage(organization_id, created_at);
