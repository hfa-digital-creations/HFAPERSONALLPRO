-- The new quotation PDF template's "Understanding Your Requirement"
-- section and cover-page budget line need this content to live on the
-- proposals row itself (not just clients.requirement_details/budget),
-- so a proposal's PDF stays reproducible/regeneratable even if the
-- client's own requirement/budget fields are later overwritten by a
-- newer WhatsApp conversation.
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS requirement_narrative TEXT;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS client_budget VARCHAR(100);
