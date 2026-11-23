-- Automated resume screening result (spec section 9) — the original
-- recruitment migration deliberately deferred this ("no PDF text-
-- extraction library... a separate, real effort"); Gemini's own native
-- PDF understanding covers it without one.
ALTER TABLE candidates
    ADD COLUMN IF NOT EXISTS screening_score INT CHECK (screening_score BETWEEN 0 AND 100),
    ADD COLUMN IF NOT EXISTS screening_notes TEXT;
