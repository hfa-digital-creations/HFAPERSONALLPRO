-- Phase 35: department/role_title were free-text; 027 added the normalized
-- department_id/designation_id FKs that supersede them. No employee rows
-- exist yet in any environment this has been checked against, so this is a
-- clean drop rather than a data migration — callers now get the same
-- "role_title"/"department" text via a join to designations/departments
-- (see hr.controller.js), so documents.service.js's offer-letter/payslip
-- renderers didn't need to change.
ALTER TABLE employees
    DROP COLUMN IF EXISTS department,
    DROP COLUMN IF EXISTS role_title;
