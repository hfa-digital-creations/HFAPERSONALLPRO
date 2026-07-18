-- Phase 59: the daily executive WhatsApp report. executive_report_phone
-- is a free-standing config value ("my personal WhatsApp" per the
-- original spec), not tied to any users row — this app's users table has
-- no phone column, and the report recipient may not even be a CRM user.
-- executive_report_last_sent_date is the guard the scheduler job checks
-- (poll-and-compare against executive_report_time, not a dynamically
-- re-registered cron expression — the simpler, self-healing option
-- Design Note B in the Phase 54+ plan already settled on) so a job that
-- ticks every few minutes never double-sends the same day.
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS executive_report_phone VARCHAR(30);
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS executive_report_time VARCHAR(5) NOT NULL DEFAULT '18:00';
ALTER TABLE workspace_settings ADD COLUMN IF NOT EXISTS executive_report_last_sent_date DATE;

-- A second, distinct template slot from Phase 56/57's is_welcome_template
-- — reused there for both the welcome message and follow-up reminders
-- since both are short lead-facing texts, but an executive report going
-- to the business owner is different enough in content/structure that a
-- real Meta template submission for it would be a separate template, not
-- the same one repurposed.
ALTER TABLE whatsapp_templates ADD COLUMN IF NOT EXISTS is_report_template BOOLEAN NOT NULL DEFAULT false;
