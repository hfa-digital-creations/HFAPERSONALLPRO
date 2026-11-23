-- 1. Durable facts the user tells the AI assistant about themselves
--    ("call me Ashik", "I prefer Tamil", "my wife's name is …"). One row
--    per fact key; telling it again overwrites. Used by chat and voice.
CREATE TABLE IF NOT EXISTS user_memory_facts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    fact_key VARCHAR(60) NOT NULL,
    fact_value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, fact_key)
);

-- 2. Sales call recordings + the call document.
ALTER TABLE sales_calls ADD COLUMN IF NOT EXISTS recording_key TEXT;
ALTER TABLE sales_calls ADD COLUMN IF NOT EXISTS recording_seconds INT;
ALTER TABLE sales_calls ADD COLUMN IF NOT EXISTS call_document TEXT;
ALTER TABLE sales_calls ADD COLUMN IF NOT EXISTS document_id UUID REFERENCES documents(id) ON DELETE SET NULL;
