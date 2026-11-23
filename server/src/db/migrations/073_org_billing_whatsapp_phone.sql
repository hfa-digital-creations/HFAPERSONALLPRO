-- Organizations have no phone field of their own (they're not CRM
-- contacts) but the subscription checkout link and its payment-success
-- receipt are both delivered over WhatsApp, so the number a super admin
-- enters when generating the checkout link needs to persist until the
-- webhook confirms payment later.
ALTER TABLE organizations
    ADD COLUMN IF NOT EXISTS billing_whatsapp_phone TEXT;
