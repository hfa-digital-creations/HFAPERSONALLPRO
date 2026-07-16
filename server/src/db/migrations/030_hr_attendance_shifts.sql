-- Phase 37: shift assignment, geolocation capture on check-in/out, and an
-- attendance correction request/approval workflow (same request-pending-
-- approve shape as leaves in 029, kept symmetric across HR sub-modules).
CREATE TABLE IF NOT EXISTS shifts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(50) NOT NULL UNIQUE,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Editable starting presets, same spirit as every other seeded lookup list
-- in this module — an admin adjusts these to match actual operating hours.
INSERT INTO shifts (name, start_time, end_time) VALUES
    ('Morning', '09:00', '18:00'),
    ('Evening', '13:00', '22:00'),
    ('Night', '22:00', '07:00'),
    ('Flexible', '00:00', '23:59')
ON CONFLICT (name) DO NOTHING;

ALTER TABLE employees ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL;

ALTER TABLE attendance
    ADD COLUMN IF NOT EXISTS check_in_lat NUMERIC(9,6),
    ADD COLUMN IF NOT EXISTS check_in_lng NUMERIC(9,6),
    ADD COLUMN IF NOT EXISTS check_out_lat NUMERIC(9,6),
    ADD COLUMN IF NOT EXISTS check_out_lng NUMERIC(9,6);

CREATE TABLE IF NOT EXISTS attendance_corrections (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
    work_date DATE NOT NULL,
    requested_check_in TIME,
    requested_check_out TIME,
    reason TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_corrections_employee ON attendance_corrections(employee_id);
