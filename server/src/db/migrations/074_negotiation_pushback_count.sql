-- Tracks how many times a lead has pushed for more discount AFTER their
-- one-time 2% negotiation discount was already applied — lets
-- negotiate_quotation_price distinguish the 1st over-cap push (AI holds
-- the line, explains value) from the 2nd (AI switches to offering a
-- human callback instead of just repeating itself).
ALTER TABLE proposals
    ADD COLUMN IF NOT EXISTS negotiation_pushback_count INT NOT NULL DEFAULT 0;
