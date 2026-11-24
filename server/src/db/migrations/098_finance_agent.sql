-- AI Finance Manager: stored reports (daily snapshot, weekly / monthly CFO
-- reports) and a flag for expenses it re-categorised.
CREATE TABLE IF NOT EXISTS finance_reports (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  kind            varchar(10) NOT NULL CHECK (kind IN ('daily', 'weekly', 'monthly')),
  period_start    date NOT NULL,
  period_end      date NOT NULL,
  metrics         jsonb NOT NULL,
  commentary      text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finance_reports_org_idx ON finance_reports (organization_id, kind, created_at DESC);

ALTER TABLE expenses ADD COLUMN IF NOT EXISTS ai_categorized boolean NOT NULL DEFAULT false;
