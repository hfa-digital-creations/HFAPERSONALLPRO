-- Phase 62: a second, separate WhatsApp channel built on whatsapp-web.js
-- (unofficial browser automation via Puppeteer/QR-login) for internal/
-- low-volume use — explicitly NOT a replacement for the official Meta
-- WhatsApp Cloud API integration (042/043/044/047_whatsapp*.sql), which
-- stays untouched as the primary/business channel. Every table here uses
-- a whatsapp_web_ prefix so nothing collides with or risks that already-
-- working system. Deliberately no broadcast_campaigns/campaign_logs/
-- scheduled_messages tables — bulk/scheduled-blast features are the
-- highest ban-risk behavior for this kind of unofficial integration and
-- were dropped from scope per an explicit user decision, not an oversight.

-- One row per connected number — multi-session by design (the user chose
-- this over a single-session MVP). status tracks the whatsapp-web-service
-- Puppeteer process's real state, pushed here via its internal API calls;
-- qr_code is cleared once status moves to 'connected'.
CREATE TABLE IF NOT EXISTS whatsapp_web_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label VARCHAR(150) NOT NULL,
    phone_number VARCHAR(30),
    status VARCHAR(20) NOT NULL DEFAULT 'initializing'
        CHECK (status IN ('initializing', 'qr_pending', 'connected', 'disconnected')),
    qr_code TEXT,
    connected_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whatsapp_web_contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    whatsapp_web_account_id UUID NOT NULL REFERENCES whatsapp_web_accounts(id) ON DELETE CASCADE,
    wa_id VARCHAR(50) NOT NULL, -- whatsapp-web.js's own contact id, e.g. "9198xxxxxxx@c.us"
    name VARCHAR(150),
    phone VARCHAR(30),
    -- Linked once matched against an existing client or a new lead is
    -- created — same "search existing, else create lead" shape as
    -- metaLeads.service.js#ingestLead, applied to this channel.
    client_id UUID REFERENCES clients(id) ON DELETE SET NULL,
    is_business BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (whatsapp_web_account_id, wa_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_web_contacts_client_id ON whatsapp_web_contacts(client_id);

CREATE TABLE IF NOT EXISTS whatsapp_web_chats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    whatsapp_web_account_id UUID NOT NULL REFERENCES whatsapp_web_accounts(id) ON DELETE CASCADE,
    wa_chat_id VARCHAR(50) NOT NULL, -- e.g. "...@c.us" (1:1) or "...@g.us" (group)
    contact_id UUID REFERENCES whatsapp_web_contacts(id) ON DELETE SET NULL, -- NULL for groups
    is_group BOOLEAN NOT NULL DEFAULT false,
    name VARCHAR(150),
    unread_count INT NOT NULL DEFAULT 0,
    last_message_at TIMESTAMPTZ,
    pinned BOOLEAN NOT NULL DEFAULT false,
    archived BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (whatsapp_web_account_id, wa_chat_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_web_chats_last_message_at ON whatsapp_web_chats(last_message_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_web_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_id UUID NOT NULL REFERENCES whatsapp_web_chats(id) ON DELETE CASCADE,
    wa_message_id VARCHAR(100),
    direction VARCHAR(10) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    -- Distinguishes an AI-drafted/sent reply from a human-typed one —
    -- same auditability reasoning as whatsapp_messages.sender_type on
    -- the official channel (043_whatsapp_conversations.sql).
    sender_type VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (sender_type IN ('contact', 'user', 'ai')),
    -- The common set only — sticker/gif/poll/location/contact-card are
    -- explicitly deferred, not silently unsupported-but-implied.
    message_type VARCHAR(20) NOT NULL DEFAULT 'text'
        CHECK (message_type IN ('text', 'image', 'video', 'document', 'audio')),
    body TEXT,
    media_path TEXT, -- MinIO object key, same storage.service.js used by every other module
    status VARCHAR(20) NOT NULL DEFAULT 'sent' CHECK (status IN ('pending', 'sent', 'delivered', 'read', 'failed')),
    error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (chat_id, wa_message_id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_web_messages_chat_id ON whatsapp_web_messages(chat_id, created_at);

-- Real day-2 usefulness, low risk, small — unlike broadcast/campaign
-- tooling these don't enable bulk/automated blasting on their own.
CREATE TABLE IF NOT EXISTS whatsapp_web_labels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(50) NOT NULL UNIQUE,
    color VARCHAR(20) NOT NULL DEFAULT 'slate',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS whatsapp_web_chat_labels (
    chat_id UUID NOT NULL REFERENCES whatsapp_web_chats(id) ON DELETE CASCADE,
    label_id UUID NOT NULL REFERENCES whatsapp_web_labels(id) ON DELETE CASCADE,
    PRIMARY KEY (chat_id, label_id)
);

CREATE TABLE IF NOT EXISTS whatsapp_web_quick_replies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shortcut VARCHAR(50) NOT NULL UNIQUE,
    body TEXT NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- None of client_activities' 5 existing type values ('note', 'call',
-- 'meeting', 'email', 'status_change') fit a WhatsApp-Web-originated
-- activity — same drop/add-constraint pattern already used in
-- 027_hr_org_structure.sql and 037_meta_campaign_analytics.sql.
ALTER TABLE client_activities DROP CONSTRAINT IF EXISTS client_activities_type_check;
ALTER TABLE client_activities ADD CONSTRAINT client_activities_type_check
    CHECK (type IN ('note', 'call', 'meeting', 'email', 'status_change', 'whatsapp_web'));
