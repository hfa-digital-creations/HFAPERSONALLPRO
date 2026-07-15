-- Links a proposal back to the deal it was generated from, closing the
-- Deal (opportunity) -> Proposal (quotation) -> Invoice (billing) chain
-- that Phase 9 already completed for Proposal -> Invoice.
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS deal_id UUID REFERENCES deals(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_proposals_deal_id ON proposals(deal_id);
