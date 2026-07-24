-- Separate, short, categorical field for "which service(s) is this lead
-- asking about" (e.g. "Website Development, Digital Marketing") — kept
-- distinct from ai_summary, which is a fuller free-text description of
-- what the lead actually needs. Same generateLeadInsights() pass that
-- already writes ai_summary now also writes this.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS ai_services_interested TEXT;
