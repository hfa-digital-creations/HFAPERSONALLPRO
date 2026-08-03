-- GST on/off + percentage for the AI-generated WhatsApp quotation PDF
-- (quotationGenerator.service.js) — a workspace-wide setting, same
-- pattern as quotation_send_mode. Defaults preserve current behavior
-- (GST was always applied at a hardcoded 18%).
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS gst_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS gst_percentage NUMERIC(5, 2) NOT NULL DEFAULT 18;
