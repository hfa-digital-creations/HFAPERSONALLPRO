-- Phase 38: configurable salary components (not hardcoded tax law — an
-- editable admin catalog, same stance as leave types/shift presets),
-- per-employee salary structure, snapshotted payslip line items, and
-- reimbursement claims.
CREATE TABLE IF NOT EXISTS salary_components (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL UNIQUE,
    component_type VARCHAR(20) NOT NULL CHECK (component_type IN ('earning', 'deduction')),
    calculation VARCHAR(20) NOT NULL DEFAULT 'fixed' CHECK (calculation IN ('fixed', 'percent_of_basic')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO salary_components (name, component_type, calculation) VALUES
    ('Basic', 'earning', 'fixed'),
    ('HRA', 'earning', 'percent_of_basic'),
    ('Conveyance Allowance', 'earning', 'fixed'),
    ('Special Allowance', 'earning', 'fixed'),
    ('Professional Tax', 'deduction', 'fixed')
ON CONFLICT (name) DO NOTHING;

CREATE TABLE IF NOT EXISTS employee_salary_structure (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    salary_component_id UUID NOT NULL REFERENCES salary_components(id) ON DELETE CASCADE,
    amount NUMERIC(12, 2) NOT NULL,
    UNIQUE (employee_id, salary_component_id)
);

-- Snapshotted (component_name/type copied, not just an FK) so a payslip's
-- history stays accurate even if a component is later renamed or deleted.
CREATE TABLE IF NOT EXISTS payslip_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payslip_id UUID NOT NULL REFERENCES payslips(id) ON DELETE CASCADE,
    salary_component_id UUID REFERENCES salary_components(id) ON DELETE SET NULL,
    component_name VARCHAR(100) NOT NULL,
    component_type VARCHAR(20) NOT NULL CHECK (component_type IN ('earning', 'deduction')),
    amount NUMERIC(12, 2) NOT NULL
);

CREATE TABLE IF NOT EXISTS reimbursements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    category VARCHAR(50) NOT NULL DEFAULT 'other' CHECK (category IN ('travel', 'food', 'fuel', 'medical', 'internet', 'other')),
    description VARCHAR(200) NOT NULL,
    amount NUMERIC(12, 2) NOT NULL,
    receipt_object_key TEXT,
    spent_on DATE NOT NULL DEFAULT CURRENT_DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    expense_id UUID REFERENCES expenses(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_employee_salary_structure_employee ON employee_salary_structure(employee_id);
CREATE INDEX IF NOT EXISTS idx_payslip_items_payslip ON payslip_items(payslip_id);
CREATE INDEX IF NOT EXISTS idx_reimbursements_employee ON reimbursements(employee_id);
