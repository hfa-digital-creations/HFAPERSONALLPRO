-- Split out from 068 so this idempotent promotion actually runs against
-- databases where 068 already applied before this line was added.
UPDATE users SET role = 'super_admin' WHERE role = 'owner';
