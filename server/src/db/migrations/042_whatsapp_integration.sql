-- Phase 54: WhatsApp Business Cloud API foundation — connection, encrypted
-- token storage, webhook capture, raw message log. Mirrors 036_meta_ads.sql's
-- shape (account -> tokens -> sub-entities -> webhook events -> message log)
-- applied to WhatsApp's own entities (a WhatsApp Business Account can own
-- several phone numbers), since both are "OAuth via the same Meta App,
-- encrypted long-lived tokens" problems. Reuses the same
-- META_TOKEN_ENCRYPTION_KEY and encryption.service.js — no new
-- secret-management surface for one more class of Meta-issued token.

CREATE TABLE IF NOT EXISTS whatsapp_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    waba_id VARCHAR(50) NOT NULL,
    business_name VARCHAR(150) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (waba_id)
);

CREATE TABLE IF NOT EXISTS whatsapp_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    whatsapp_account_id UUID NOT NULL REFERENCES whatsapp_accounts(id) ON DELETE CASCADE,
    encrypted_token TEXT NOT NULL, -- system-user permanent token, AES-256-GCM via encryption.service.js
    expires_at TIMESTAMPTZ,        -- NULL for permanent tokens (the normal case for Cloud API)
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One WABA can own several phone numbers; is_default picks which one
-- outbound sends use unless a call specifies one explicitly.
CREATE TABLE IF NOT EXISTS whatsapp_phone_numbers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    whatsapp_account_id UUID NOT NULL REFERENCES whatsapp_accounts(id) ON DELETE CASCADE,
    phone_number_id VARCHAR(50) NOT NULL, -- Meta's Phone Number ID (send target in the Graph API URL)
    display_phone_number VARCHAR(30),
    verified_name VARCHAR(150),
    quality_rating VARCHAR(20),
    is_default BOOLEAN NOT NULL DEFAULT false,
    connected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (phone_number_id)
);

-- Mirrors meta_webhook_events exactly — durable log first, ack fast,
-- process after, self-healing (processed=false rows are safe to retry
-- manually) — same documented anti-queue stance as the Meta leadgen webhook.
CREATE TABLE IF NOT EXISTS whatsapp_webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(20) NOT NULL, -- 'messages' | 'statuses'
    payload JSONB NOT NULL,
    signature_valid BOOLEAN NOT NULL,
    processed BOOLEAN NOT NULL DEFAULT false,
    processed_at TIMESTAMPTZ,
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per WhatsApp message, either direction. client_id is a
-- best-effort phone-match at write time, not authoritative routing — a
-- later phase's conversation-thread model owns that; left nullable/
-- unlinked when no matching client exists yet (e.g. an inbound message
-- from an unknown number).
CREATE TABLE IF NOT EXISTS whatsapp_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    wa_message_id VARCHAR(100), -- Meta's message id; NULL until Meta confirms an outbound send
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    phone_number_id UUID REFERENCES whatsapp_phone_numbers(id) ON DELETE SET NULL,
    direction VARCHAR(10) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    message_type VARCHAR(20) NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'template', 'document', 'image')),
    template_name VARCHAR(100), -- set only when message_type = 'template'
    body TEXT,
    status VARCHAR(20) NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'sent', 'delivered', 'read', 'failed')),
    error TEXT,
    raw_payload JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_whatsapp_messages_wa_message_id ON whatsapp_messages(wa_message_id) WHERE wa_message_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_client ON whatsapp_messages(client_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_webhook_events_processed ON whatsapp_webhook_events(processed);
