-- Phase 55: external-lead conversation model + the AI sales conversation
-- agent's supporting tables. Deliberately a parallel schema to
-- conversations/messages, not a reuse of them: conversations.user_id is a
-- NOT NULL FK to users (one authenticated internal HFA OS user per thread)
-- and messages.role is a 3-party model (user/assistant/system) with no
-- room for "a human salesperson typed this after taking over" without
-- overloading roles into ambiguity. A WhatsApp lead has no users row at
-- all, so this needs its own shape, keyed by client_id instead.

CREATE TABLE IF NOT EXISTS whatsapp_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    phone_number_id UUID REFERENCES whatsapp_phone_numbers(id) ON DELETE SET NULL,
    -- The lead's raw WhatsApp id (Meta's `from`/wa_id, digits only, no +) —
    -- stored once from the first inbound message so replying later (an
    -- approved draft, a follow-up) never depends on re-deriving it via
    -- clients.phone's fuzzy last-10-digits match.
    lead_wa_id VARCHAR(30) NOT NULL,
    -- bot_active: AI replies freely. pending_human: AI paused, waiting on
    -- a human (Phase 58 sets this on buying-intent/pricing detection).
    -- human_active: a human has taken over entirely. closed: done.
    status VARCHAR(20) NOT NULL DEFAULT 'bot_active'
        CHECK (status IN ('bot_active', 'pending_human', 'human_active', 'closed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- One thread per client for now — the simplest correct model; nothing
    -- in this app's Meta Ads lead flow creates multiple concurrent
    -- WhatsApp conversations for the same CRM contact.
    UNIQUE (client_id)
);

-- conversation_id links a Phase 54 whatsapp_messages row to its thread.
-- sender_type distinguishes who actually produced an outbound message —
-- the exact ambiguity ("did the AI or a human send this?") the existing
-- messages.role 3-party model can't express without overloading a value.
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS conversation_id UUID REFERENCES whatsapp_conversations(id) ON DELETE SET NULL;
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS sender_type VARCHAR(10) CHECK (sender_type IN ('lead', 'ai', 'human', 'system'));

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_conversation ON whatsapp_messages(conversation_id);

-- Single-tenant admin settings. id is a boolean CHECKed to true, not a
-- style choice — it's what makes "only one row can ever exist" a real
-- DB-enforced guarantee (a second INSERT collides on the PK) rather than
-- a convention every caller has to remember to respect.
CREATE TABLE IF NOT EXISTS workspace_settings (
    id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id = true),
    whatsapp_autonomy_mode VARCHAR(20) NOT NULL DEFAULT 'draft_and_approve'
        CHECK (whatsapp_autonomy_mode IN ('draft_and_approve', 'fully_autonomous')),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO workspace_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- The WhatsApp-side analogue of ai_pending_actions (026_ai_tool_calls.sql)
-- for draft_and_approve mode — a separate table rather than reusing that
-- one, since ai_pending_actions.conversation_id/user_id both point at the
-- internal conversations/users shape this thread doesn't have.
CREATE TABLE IF NOT EXISTS whatsapp_pending_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES whatsapp_conversations(id) ON DELETE CASCADE,
    drafted_body TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_pending_actions_conversation ON whatsapp_pending_actions(conversation_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_pending_actions_status ON whatsapp_pending_actions(status) WHERE status = 'pending';
