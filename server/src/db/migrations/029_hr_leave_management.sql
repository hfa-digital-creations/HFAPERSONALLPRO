-- Phase 36: adds leave types, a holiday calendar, and per-employee leave
-- balances. Balances are computed from approved leaves at read time (see
-- getEmployeeLeaveBalance in hr.controller.js), not stored here — a
-- derived value can't drift out of sync with the leave records the way a
-- manually-accrued balance table could.
CREATE TABLE IF NOT EXISTS leave_types (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(50) NOT NULL UNIQUE,
    annual_quota_days NUMERIC(5,1), -- NULL = no fixed quota (e.g. Loss of Pay, WFH)
    is_paid BOOLEAN NOT NULL DEFAULT true,
    counts_towards_balance BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Common categories with sensible, fully-editable starting quotas — not a
-- verified statutory entitlement table. Same spirit as 027's
-- employment_types seed: an admin edits these to match their actual
-- policy before relying on the numbers.
INSERT INTO leave_types (name, annual_quota_days, is_paid, counts_towards_balance) VALUES
    ('Annual Leave', 12, true, true),
    ('Casual Leave', 12, true, true),
    ('Sick Leave', 12, true, true),
    ('Maternity Leave', 182, true, true),
    ('Paternity Leave', 15, true, true),
    ('Comp Off', NULL, true, true),
    ('Loss of Pay', NULL, false, false),
    ('Work From Home', NULL, true, false)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE leaves
    ADD COLUMN IF NOT EXISTS leave_type_id UUID REFERENCES leave_types(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS is_half_day BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS holidays (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    holiday_date DATE NOT NULL,
    region VARCHAR(100), -- NULL = company-wide; free text (e.g. "Tamil Nadu") for regional holidays
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (name, holiday_date)
);

CREATE INDEX IF NOT EXISTS idx_leaves_leave_type ON leaves(leave_type_id);
CREATE INDEX IF NOT EXISTS idx_holidays_date ON holidays(holiday_date);
