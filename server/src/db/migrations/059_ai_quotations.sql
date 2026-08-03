-- Supports the WhatsApp AI's new budget/detailed-requirement gathering
-- and the auto-quotation feature built on top of it.

-- Short, table-displayable (Contacts list) — free text rather than a
-- strict numeric range, since real leads answer in varied Indian
-- budget language ("50k-1L", "under 50000", "not sure yet").
ALTER TABLE clients ADD COLUMN IF NOT EXISTS budget VARCHAR(100);
-- The detailed, narrative requirement gathered by the WhatsApp AI
-- (which service, which sub-service, specifics) — separate from
-- ai_summary/ai_services_interested, which belong to the on-demand AI
-- Lead Insights pass (039_ai_lead_insights.sql) and must not be
-- overwritten by this different, tool-driven collection flow.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS requirement_details TEXT;

-- The editable price list the AI quotation generator draws from —
-- deliberately never lets the AI invent a price; if a needed
-- sub-service has no active priced row here, the quotation generator
-- skips auto-sending and flags it for a human instead (see
-- quotationGenerator.service.js). category matches the six real
-- service areas already listed in whatsappOrchestrator.js's system
-- prompt (kept as free text here rather than a CHECK constraint so a
-- seventh category doesn't require a migration to add).
CREATE TABLE IF NOT EXISTS service_rate_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    category VARCHAR(100) NOT NULL,
    sub_service VARCHAR(150) NOT NULL,
    description TEXT,
    price NUMERIC(12, 2),
    price_type VARCHAR(20) NOT NULL DEFAULT 'fixed' CHECK (price_type IN ('fixed', 'starting_at', 'monthly')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    sort_order INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Traceability for AI-generated quotations — which conversation/channel
-- produced this proposal, distinct from client_id ("to whom") which
-- proposals already had. source stays free text (not a CHECK enum) for
-- the same "no migration for a new value" reason as service_rate_cards
-- .category.
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS source VARCHAR(30) NOT NULL DEFAULT 'manual';
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS whatsapp_web_chat_id UUID REFERENCES whatsapp_web_chats(id) ON DELETE SET NULL;

-- Mirrors whatsapp_autonomy_mode's exact shape/spirit but is
-- deliberately a SEPARATE setting (not reused) — the user explicitly
-- asked to control quotation sending independently of general chat
-- autonomy. Defaults to manual_send: sending a real priced quotation
-- automatically is a materially bigger real-world consequence than an
-- autonomous chat reply, so it starts conservative regardless of
-- whatever the chat autonomy mode is already set to.
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS quotation_send_mode VARCHAR(20) NOT NULL DEFAULT 'manual_send'
    CHECK (quotation_send_mode IN ('manual_send', 'auto_send'));

-- whatsapp_web_pending_actions was text-only (drafted_body) — a
-- quotation draft needs to carry a generated PDF instead of/alongside
-- a text body. Both nullable: a plain text draft (the existing AI
-- reply flow) leaves these null; a quotation draft sets them and may
-- leave drafted_body null or use it as a caption.
ALTER TABLE whatsapp_web_pending_actions ADD COLUMN IF NOT EXISTS media_path VARCHAR(255);
ALTER TABLE whatsapp_web_pending_actions ADD COLUMN IF NOT EXISTS media_filename VARCHAR(255);
ALTER TABLE whatsapp_web_pending_actions ADD COLUMN IF NOT EXISTS proposal_id UUID REFERENCES proposals(id) ON DELETE CASCADE;
