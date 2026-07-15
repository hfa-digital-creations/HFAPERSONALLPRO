ALTER TABLE clients ADD COLUMN IF NOT EXISTS address TEXT;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS website VARCHAR(255);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS source VARCHAR(50);
ALTER TABLE clients ADD COLUMN IF NOT EXISTS next_follow_up_date DATE;

-- A real CRM needs an activity timeline, not just a single free-text
-- "notes" field — calls, meetings logged, and status changes all need
-- their own history entries rather than overwriting one column.
CREATE TABLE IF NOT EXISTS client_activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    type VARCHAR(20) NOT NULL DEFAULT 'note' CHECK (type IN ('note', 'call', 'meeting', 'email', 'status_change')),
    content TEXT NOT NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_activities_client_id ON client_activities(client_id);
CREATE INDEX IF NOT EXISTS idx_clients_next_follow_up_date ON clients(next_follow_up_date);
