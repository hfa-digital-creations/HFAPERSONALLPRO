-- Phase 51: notification center — real-time push (Socket.io) + an in-app
-- bell dropdown on top of the existing DB-only notifications table, plus
-- opt-in email.
--
-- A single nullable client-side path so a notification can be clicked
-- somewhere real — both existing writers (a task assignment, a Meta lead
-- match) have an actual destination. No generic entity_type/entity_id
-- polymorphic-association plumbing; nothing else in this schema uses
-- that shape, and one link column is enough for what exists today.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS link VARCHAR(500);

-- The notification center's hot query is "how many unread does this
-- user have" (checked on every fetch, for the badge).
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON notifications(user_id) WHERE is_read = false;

-- Opt-in, default false, per the spec's literal wording and the Tavily
-- precedent: a feature that stays silent until deliberately turned on.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_notifications_enabled BOOLEAN NOT NULL DEFAULT false;
