-- Phase 57: automated follow-up cadence. follow_up_stage counts how many
-- cadence steps have already been attempted (0 = none yet, up to the
-- cadence length — see followUpCadence.service.js's CADENCE_HOURS) so the
-- scheduler never re-sends a stage that already went out or was drafted.
-- last_outbound_at is the anchor every cadence delay is measured from —
-- updated whenever ANY outbound message actually sends (welcome, a
-- normal AI reply, or a follow-up itself), so a lead who replies and then
-- goes quiet again gets a fresh cadence window from that new reply, not
-- from the original welcome message.
ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS follow_up_stage SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE whatsapp_conversations ADD COLUMN IF NOT EXISTS last_outbound_at TIMESTAMPTZ;
