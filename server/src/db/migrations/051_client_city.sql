-- Explicit "city" field for the WhatsApp lead-collection flow
-- (whatsappTools.js#save_lead_details) — the existing `address` column is
-- free-text and not what's being asked for/displayed specifically here.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS city VARCHAR(100);
