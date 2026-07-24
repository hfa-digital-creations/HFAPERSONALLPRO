-- The language a WhatsApp lead chooses to be chatted in (e.g. "English",
-- "Tamil", "Hindi") — a human-readable value, not an ISO code, so it can
-- be dropped directly into an AI prompt instruction ("always reply in
-- {{preferred_language}}") without a lookup table.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS preferred_language VARCHAR(50);
