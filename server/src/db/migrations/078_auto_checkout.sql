-- Marks a checkout the scheduler performed on an employee's behalf
-- (never done automatically before this — shifts.end_time already
-- existed as the admin-configured checkout time, but nothing ever acted
-- on it) so attendance reports can tell a real checkout apart from one
-- the system filled in after the employee forgot.
ALTER TABLE attendance
    ADD COLUMN IF NOT EXISTS auto_checked_out BOOLEAN NOT NULL DEFAULT false;
