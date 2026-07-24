-- Tracks when a chat was last escalated to pending_human, so an inbound
-- message arriving well after that with no human reply since can trigger
-- an automatic resume back to bot_active instead of staying silently
-- stuck forever (there was previously no way back at all, manual or
-- automatic, once a chat left bot_active).
ALTER TABLE whatsapp_web_chats ADD COLUMN IF NOT EXISTS handed_off_at TIMESTAMPTZ;
