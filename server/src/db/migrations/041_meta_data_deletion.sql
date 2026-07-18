-- Meta's "Data Deletion Request Callback" requirement (App Dashboard ->
-- Settings -> Basic -> Data Deletion). A durable record independent of
-- meta_accounts on purpose: fulfilling a request deletes the matching
-- meta_accounts row (cascading to tokens/pages/ad accounts/campaigns/etc
-- via the existing ON DELETE CASCADE chain), so logging inside that same
-- row's family would just delete the evidence that a deletion happened.
-- This table is what a request's confirmation_code looks up to render the
-- status page Meta requires the callback response to link to.
CREATE TABLE IF NOT EXISTS meta_data_deletion_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    meta_user_id VARCHAR(50) NOT NULL,
    confirmation_code VARCHAR(64) NOT NULL UNIQUE,
    accounts_deleted INT NOT NULL DEFAULT 0,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_data_deletion_requests_code ON meta_data_deletion_requests(confirmation_code);
