-- Post-Phase-60 fix: whatsappAuth.controller.js's OAuth callback never
-- called the WhatsApp Cloud API's equivalent of subscribePageToWebhook()
-- (meta.service.js, called for every connected Meta Ads page) — no
-- connected WABA has ever actually been subscribed to receive real
-- webhook events from Meta, so real inbound messages and delivery
-- status updates have never arrived, only fabricated test payloads
-- used during verification. Mirrors meta_pages.webhook_subscribed so
-- this state is tracked and can be surfaced honestly, not assumed.
ALTER TABLE whatsapp_accounts ADD COLUMN IF NOT EXISTS webhook_subscribed BOOLEAN NOT NULL DEFAULT false;

-- The actual root cause of a real, separately-reported bug: a template
-- send can return a real wamid (Meta accepted and queued it) while the
-- sending number itself has never completed WhatsApp's own phone
-- verification (an SMS/voice OTP step done in Meta's WhatsApp Manager,
-- outside anything this app can do) — messages then silently never
-- reach a real device, with nothing in this app's own data explaining
-- why until now. Surfaced directly instead of requiring a manual Graph
-- API diagnostic each time.
ALTER TABLE whatsapp_phone_numbers ADD COLUMN IF NOT EXISTS code_verification_status VARCHAR(30);
