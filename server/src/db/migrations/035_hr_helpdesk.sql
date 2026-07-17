-- Phase 42: extends the existing support_tickets module with HR ticket
-- categories and an optional employee link, rather than building a
-- parallel ticket system. Existing client-tied tickets default to
-- 'general' -- zero behavior change for the existing Support page.
ALTER TABLE support_tickets
    ADD COLUMN IF NOT EXISTS category VARCHAR(20) NOT NULL DEFAULT 'general'
        CHECK (category IN ('general', 'hr_policy', 'hr_it', 'hr_payroll', 'hr_asset', 'hr_complaint')),
    ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES employees(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_support_tickets_category ON support_tickets(category);
CREATE INDEX IF NOT EXISTS idx_support_tickets_employee ON support_tickets(employee_id);
