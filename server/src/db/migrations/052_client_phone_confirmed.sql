-- Distinguishes a phone number this app is confident is real and
-- callable from one that's only a placeholder — needed because WhatsApp's
-- newer "LID" privacy addressing (see Phase 63's ROADMAP entry) means the
-- number whatsapp-web.js auto-populates for some inbound contacts is an
-- internal LID pseudo-number, not a real phone number. The WhatsApp AI
-- (whatsappTools.js#save_lead_details) only asks the lead to confirm a
-- real contact number when this is false.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS phone_confirmed BOOLEAN NOT NULL DEFAULT false;
