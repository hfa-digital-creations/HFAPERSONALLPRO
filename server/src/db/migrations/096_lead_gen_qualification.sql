-- AI Lead Generation + Sales Qualification agents.

-- Businesses the Lead Gen agent found on the public web, with its audit of
-- their online presence. Qualified ones become CRM leads (client_id).
CREATE TABLE IF NOT EXISTS lead_prospects (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  business_name   varchar(200) NOT NULL,
  category        varchar(100),
  city            varchar(100),
  website         text,
  instagram       text,
  phone           varchar(30),
  source_url      text,
  dedupe_key      varchar(300) NOT NULL,
  audit           jsonb NOT NULL DEFAULT '{}',
  gaps            text,
  services        text,
  score           smallint,
  status          varchar(20) NOT NULL DEFAULT 'new'
                  CHECK (status IN ('new', 'qualified', 'skipped', 'contacted', 'replied', 'converted', 'do_not_contact')),
  client_id       uuid REFERENCES clients(id) ON DELETE SET NULL,
  outreach_text   text,
  public_token    varchar(40) UNIQUE,
  contacted_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS lead_prospects_org_status_idx ON lead_prospects (organization_id, status, created_at DESC);

-- Never contact these again (asked to stop / marked unfit).
CREATE TABLE IF NOT EXISTS do_not_contact (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  phone           varchar(30),
  domain          varchar(200),
  reason          text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS do_not_contact_phone_idx ON do_not_contact (organization_id, phone);

-- The Sales Qualification agent's verdict on each lead (BANT + fit).
ALTER TABLE clients ADD COLUMN IF NOT EXISTS qualification jsonb;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS qualification_grade varchar(10)
  CHECK (qualification_grade IN ('hot', 'warm', 'cold', 'unfit'));
ALTER TABLE clients ADD COLUMN IF NOT EXISTS qualification_score smallint;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS qualification_reason text;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS qualification_attempts smallint NOT NULL DEFAULT 0;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS qualification_override boolean NOT NULL DEFAULT false;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS qualified_at timestamptz;
ALTER TABLE clients ADD COLUMN IF NOT EXISTS requalify_after date;
CREATE INDEX IF NOT EXISTS clients_qualification_idx ON clients (organization_id, qualification_grade);
