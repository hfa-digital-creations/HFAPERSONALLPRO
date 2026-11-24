-- Tenant isolation for HR, recruitment, assets and expenses.
--
-- These tables had no organization_id, so a second organization on the same
-- HFA OS would have seen the first one's employees, payroll, candidates...
-- Instead of hand-editing ~100 queries, isolation is enforced by Postgres
-- row-level security:
--   * every table gets organization_id, filled automatically on insert
--     (from the request's organization, else from the parent row, else from
--     the creating user, else — single-organization installs — the only org);
--   * db.js runs queries that touch these tables, for a request that has an
--     organization, inside a transaction as the restricted role hfa_app with
--     app.org_id set — the policies below then only expose that org's rows;
--   * built-in defaults (seeded employment types, leave types, salary
--     components, shifts) stay shared (organization_id NULL): every org can
--     read them, none can change them.
-- Requests without an organization (super admin platform view, background
-- jobs) behave exactly as before.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'hfa_app') THEN
    CREATE ROLE hfa_app NOLOGIN;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO hfa_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hfa_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO hfa_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO hfa_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hfa_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO hfa_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO hfa_app;

CREATE OR REPLACE FUNCTION app_org() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.org_id', true), '')::uuid
$$;

-- BEFORE INSERT: organization_id from the request, else the parent row
-- (TG_ARGV[0] = parent table, TG_ARGV[1] = foreign-key column), else the
-- creating user, else the only organization (single-org install).
-- TG_ARGV[2] = 'shared' keeps context-free inserts (seeds) shared (NULL).
CREATE OR REPLACE FUNCTION set_row_org() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  fk text;
  parent_org uuid;
BEGIN
  IF NEW.organization_id IS NULL THEN
    NEW.organization_id := app_org();
  END IF;
  IF NEW.organization_id IS NULL AND TG_NARGS >= 2 AND TG_ARGV[0] <> '' THEN
    fk := to_jsonb(NEW) ->> TG_ARGV[1];
    IF fk IS NOT NULL THEN
      EXECUTE format('SELECT organization_id FROM %I WHERE id = $1', TG_ARGV[0]) INTO parent_org USING fk::uuid;
      NEW.organization_id := parent_org;
    END IF;
  END IF;
  IF NEW.organization_id IS NULL AND (to_jsonb(NEW) ? 'created_by') AND (to_jsonb(NEW) ->> 'created_by') IS NOT NULL THEN
    SELECT organization_id INTO NEW.organization_id FROM users WHERE id = (to_jsonb(NEW) ->> 'created_by')::uuid;
  END IF;
  IF NEW.organization_id IS NULL AND NOT (TG_NARGS >= 3 AND TG_ARGV[2] = 'shared') AND (SELECT count(*) FROM organizations) = 1 THEN
    SELECT id INTO NEW.organization_id FROM organizations LIMIT 1;
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE
  -- table, parent table, fk column, 'shared' for lookup tables with built-in defaults
  spec text[][] := ARRAY[
    ['employees', '', '', ''],
    ['departments', '', '', ''],
    ['branches', '', '', ''],
    ['designations', 'departments', 'department_id', ''],
    ['employment_types', '', '', 'shared'],
    ['shifts', '', '', 'shared'],
    ['leave_types', '', '', 'shared'],
    ['salary_components', '', '', 'shared'],
    ['holidays', '', '', ''],
    ['attendance', 'employees', 'employee_id', ''],
    ['attendance_corrections', 'employees', 'employee_id', ''],
    ['leaves', 'employees', 'employee_id', ''],
    ['payroll_runs', '', '', ''],
    ['payslips', 'employees', 'employee_id', ''],
    ['payslip_items', 'payslips', 'payslip_id', ''],
    ['reimbursements', 'employees', 'employee_id', ''],
    ['employee_documents', 'employees', 'employee_id', ''],
    ['employee_events', 'employees', 'employee_id', ''],
    ['employee_salary_structure', 'employees', 'employee_id', ''],
    ['employee_goals', 'employees', 'employee_id', ''],
    ['performance_reviews', 'employees', 'employee_id', ''],
    ['onboarding_tasks', 'employees', 'employee_id', ''],
    ['job_openings', '', '', ''],
    ['candidates', 'job_openings', 'job_opening_id', ''],
    ['interviews', 'candidates', 'candidate_id', ''],
    ['interview_feedback', 'interviews', 'interview_id', ''],
    ['company_assets', '', '', ''],
    ['asset_allocations', 'company_assets', 'asset_id', ''],
    ['expenses', '', '', '']
  ];
  t text[];
  only_org uuid;
BEGIN
  SELECT CASE WHEN count(*) = 1 THEN min(id::text)::uuid END INTO only_org FROM organizations;
  FOREACH t SLICE 1 IN ARRAY spec LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE', t[1]);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON %I (organization_id)', t[1] || '_org_idx', t[1]);
    -- Existing rows belong to the only organization; built-in defaults stay shared.
    IF t[4] <> 'shared' AND only_org IS NOT NULL THEN
      EXECUTE format('UPDATE %I SET organization_id = $1 WHERE organization_id IS NULL', t[1]) USING only_org;
    END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS set_org ON %I', t[1]);
    EXECUTE format('CREATE TRIGGER set_org BEFORE INSERT ON %I FOR EACH ROW EXECUTE FUNCTION set_row_org(%L, %L, %L)', t[1], t[2], t[3], t[4]);
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t[1]);
    EXECUTE format('DROP POLICY IF EXISTS org_read ON %I', t[1]);
    EXECUTE format('DROP POLICY IF EXISTS org_insert ON %I', t[1]);
    EXECUTE format('DROP POLICY IF EXISTS org_update ON %I', t[1]);
    EXECUTE format('DROP POLICY IF EXISTS org_delete ON %I', t[1]);
    -- Read: own rows + shared defaults. Change: own rows only.
    EXECUTE format('CREATE POLICY org_read ON %I FOR SELECT TO hfa_app USING (app_org() IS NULL OR organization_id = app_org() OR organization_id IS NULL)', t[1]);
    EXECUTE format('CREATE POLICY org_insert ON %I FOR INSERT TO hfa_app WITH CHECK (app_org() IS NULL OR organization_id = app_org())', t[1]);
    EXECUTE format('CREATE POLICY org_update ON %I FOR UPDATE TO hfa_app USING (app_org() IS NULL OR organization_id = app_org()) WITH CHECK (app_org() IS NULL OR organization_id = app_org())', t[1]);
    EXECUTE format('CREATE POLICY org_delete ON %I FOR DELETE TO hfa_app USING (app_org() IS NULL OR organization_id = app_org())', t[1]);
  END LOOP;
END $$;
