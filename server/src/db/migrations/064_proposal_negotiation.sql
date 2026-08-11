-- Supports automatic one-time price negotiation on an AI-generated
-- quotation: a lead pushing back on price gets a flat, capped 2%
-- discount applied once and the quotation resent; a second ask does not
-- stack another discount (see quotationNegotiation.service.js) —
-- discount_percent > 0 is the guard that enforces the cap.
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 0;
