-- Supports: lead confirms an AI-generated quotation over WhatsApp ->
-- auto-converted to an invoice -> a real Zoho Payments payment link sent
-- back over WhatsApp -> Zoho's webhook marks the invoice paid -> a
-- project (+ starter sprint) auto-creates. Zoho integration itself is
-- built and wired end-to-end but genuinely inert without real API
-- credentials (see env.js's zoho section) — this schema exists either way
-- since it's needed regardless of which gateway ends up configured.

ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_link_url TEXT;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_link_id VARCHAR(150);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_gateway VARCHAR(30);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS payment_link_sent_at TIMESTAMPTZ;

ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway VARCHAR(30);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_payment_id VARCHAR(150);
-- Partial unique index (not a plain UNIQUE column) — most rows are
-- manually-recorded payments with no gateway_payment_id at all; a normal
-- UNIQUE constraint treats every NULL as distinct in Postgres anyway, but
-- being a partial index here makes the real intent explicit: only a
-- gateway-originated payment needs this de-dupe guard, so a webhook
-- delivered twice for the same Zoho payment can never create two rows.
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_gateway_payment_id
    ON payments(gateway_payment_id) WHERE gateway_payment_id IS NOT NULL;

-- Mirrors meta_webhook_events (043_whatsapp_conversations.sql's sibling
-- migration for Meta) — same durable-log-before-processing shape so a
-- crash mid-processing never silently drops a real payment confirmation.
CREATE TABLE IF NOT EXISTS zoho_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(100),
    payload JSONB NOT NULL,
    signature_valid BOOLEAN NOT NULL DEFAULT false,
    processed BOOLEAN NOT NULL DEFAULT false,
    processed_at TIMESTAMPTZ,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
