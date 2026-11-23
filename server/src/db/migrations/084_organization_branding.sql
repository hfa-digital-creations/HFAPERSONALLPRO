-- Per-organization branding/customization (spec section 15).
ALTER TABLE organizations
    ADD COLUMN IF NOT EXISTS logo_object_key TEXT,
    ADD COLUMN IF NOT EXISTS brand_color VARCHAR(7);
