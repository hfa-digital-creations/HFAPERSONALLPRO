-- Distinguishes admin-authored business knowledge (FAQs, policies,
-- pricing, business info — spec section 7/8) from the existing
-- auto-generated document kinds (proposal/invoice/note/other), so the UI
-- can tell "AI/system generated" and "admin wrote this directly" apart.
ALTER TABLE documents DROP CONSTRAINT IF EXISTS documents_kind_check;
ALTER TABLE documents ADD CONSTRAINT documents_kind_check
    CHECK (kind IN ('proposal', 'invoice', 'note', 'other', 'manual'));

ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS category VARCHAR(30)
        CHECK (category IN ('business_info', 'services', 'products', 'pricing', 'policies', 'faq', 'target_customers', 'processes', 'contact_info', 'brand', 'other')),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();
