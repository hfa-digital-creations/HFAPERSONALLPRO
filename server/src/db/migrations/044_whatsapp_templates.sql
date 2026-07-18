-- Phase 56: wiring the automatic welcome-message pipeline requires a real
-- approved Message Template to send (WhatsApp rejects free-form text as a
-- business-initiated first contact — only a pre-approved template works
-- outside a 24h window the recipient opened). Meta's own dashboard is
-- where templates actually get created/submitted for review; this table
-- is just where the app records which one an admin has already gotten
-- approved and wants used as the welcome message, not a template-builder.
CREATE TABLE IF NOT EXISTS whatsapp_templates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    language_code VARCHAR(10) NOT NULL DEFAULT 'en_US',
    is_welcome_template BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (name, language_code)
);

-- A pending draft needs to remember whether it was meant to be sent as a
-- template (a cold welcome message — no open 24h window exists yet) or
-- free text (a reply inside an already-open conversation, Phase 55's
-- original case) so approving it calls the right Graph API shape.
-- Defaulting existing rows to 'text' preserves Phase 55's exact behavior.
ALTER TABLE whatsapp_pending_actions ADD COLUMN IF NOT EXISTS message_type VARCHAR(20) NOT NULL DEFAULT 'text' CHECK (message_type IN ('text', 'template'));
ALTER TABLE whatsapp_pending_actions ADD COLUMN IF NOT EXISTS template_name VARCHAR(100);
