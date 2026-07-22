-- Reverses Phase 62's original scoping decision: the official Meta
-- WhatsApp Cloud API integration (042/043/044/045/046/047_whatsapp*.sql)
-- is removed entirely, per an explicit user decision to run ALL WhatsApp
-- automation — welcome messages, follow-up cadence, AI auto-reply, human
-- handoff, the daily executive report — on whatsapp-web.js instead. This
-- is real, irreversible data loss on whatever was in these tables; that's
-- the intended outcome of "remove the official API", not an accident.
--
-- workspace_settings is NOT dropped — whatsapp_autonomy_mode and the
-- executive_report_* columns mean exactly the same thing for the one
-- remaining channel, so the table is kept and reused as-is.
DROP TABLE IF EXISTS whatsapp_pending_actions CASCADE;
DROP TABLE IF EXISTS whatsapp_messages CASCADE;
DROP TABLE IF EXISTS whatsapp_conversations CASCADE;
DROP TABLE IF EXISTS whatsapp_templates CASCADE;
DROP TABLE IF EXISTS whatsapp_webhook_events CASCADE;
DROP TABLE IF EXISTS whatsapp_phone_numbers CASCADE;
DROP TABLE IF EXISTS whatsapp_tokens CASCADE;
DROP TABLE IF EXISTS whatsapp_accounts CASCADE;

-- whatsapp_web_chats becomes "the conversation" — the exact automation
-- state whatsapp_conversations used to carry (Phase 55/58), ported onto
-- the one remaining channel's own chat row instead of a second parallel
-- table. bot_active/pending_human/human_active/closed and the 4-stage
-- follow-up cadence mean exactly what they meant before.
ALTER TABLE whatsapp_web_chats
    ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'bot_active'
        CHECK (status IN ('bot_active', 'pending_human', 'human_active', 'closed')),
    ADD COLUMN follow_up_stage INT NOT NULL DEFAULT 0,
    ADD COLUMN last_outbound_at TIMESTAMPTZ;

-- The whatsapp_pending_actions analogue for draft_and_approve mode — no
-- template columns, since whatsapp-web.js sends free text with no Meta
-- approval step, so there's nothing to record beyond the drafted body.
CREATE TABLE IF NOT EXISTS whatsapp_web_pending_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_id UUID NOT NULL REFERENCES whatsapp_web_chats(id) ON DELETE CASCADE,
    drafted_body TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_web_pending_actions_chat ON whatsapp_web_pending_actions(chat_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_web_pending_actions_status ON whatsapp_web_pending_actions(status) WHERE status = 'pending';

-- Which connected number automation (welcome/follow-up/report/AI-reply)
-- sends from — the whatsapp_web.js analogue of whatsapp_phone_numbers
-- .is_default. Application code clears any existing true before setting
-- a new one (same pattern the old setDefaultNumber used), so a partial
-- unique index isn't needed to guarantee at most one.
ALTER TABLE whatsapp_web_accounts ADD COLUMN is_automation_default BOOLEAN NOT NULL DEFAULT false;
