-- Payroll: one run per calendar month, one payslip per active employee at
-- run time. Deliberately simple — full monthly_salary paid out, no tax
-- slabs/PF/ESI computation (that's real compliance law, not something to
-- fabricate) and no leave-based proration (employees.status/leaves don't
-- currently distinguish paid vs unpaid leave). This is an honest "pay the
-- roster, log it to Finance" tool, not a compliance engine.
CREATE TABLE IF NOT EXISTS payroll_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_month INT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    period_year INT NOT NULL CHECK (period_year BETWEEN 2000 AND 2100),
    run_date TIMESTAMPTZ NOT NULL DEFAULT now(),
    expense_id UUID REFERENCES expenses(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE (period_month, period_year)
);

CREATE TABLE IF NOT EXISTS payslips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payroll_run_id UUID NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    gross_pay NUMERIC(12, 2) NOT NULL,
    deductions NUMERIC(12, 2) NOT NULL DEFAULT 0,
    net_pay NUMERIC(12, 2) NOT NULL,
    pdf_path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payslips_payroll_run_id ON payslips(payroll_run_id);
CREATE INDEX IF NOT EXISTS idx_payslips_employee_id ON payslips(employee_id);
