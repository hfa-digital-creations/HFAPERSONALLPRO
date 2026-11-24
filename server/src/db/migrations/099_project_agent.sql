-- AI Project Manager: each project's health from the daily check.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS health varchar(10) CHECK (health IN ('on_track', 'at_risk', 'late', 'done'));
ALTER TABLE projects ADD COLUMN IF NOT EXISTS health_note text;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS health_checked_at timestamptz;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS progress_pct smallint;
