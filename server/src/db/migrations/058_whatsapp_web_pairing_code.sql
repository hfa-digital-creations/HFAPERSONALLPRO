-- Adds the "Link with phone number" alternative to QR-code scanning for
-- connecting a WhatsApp Web account (whatsapp-web.js's requestPairingCode
-- flow). qr_code and pairing_code are mutually exclusive at any given
-- moment — whichever linking method was last started is the one with a
-- non-null value; see whatsappWeb.service.js#updateAccountStatus for how
-- that's enforced.
ALTER TABLE whatsapp_web_accounts ADD COLUMN IF NOT EXISTS pairing_code VARCHAR(20);
