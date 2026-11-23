-- Tracks which rows came from the AI project-analysis pipeline
-- (projectAutoCreate.service.js) vs. manual admin action, and whether an
-- admin has since hand-edited an AI-generated row — lets a future
-- re-run/retry of AI analysis skip anything manually touched instead of
-- silently overwriting it (spec: "manual changes must have priority").
ALTER TABLE tasks
    ADD COLUMN IF NOT EXISTS generated_by_ai BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS manually_modified_at TIMESTAMPTZ;

ALTER TABLE sprints
    ADD COLUMN IF NOT EXISTS goal TEXT,
    ADD COLUMN IF NOT EXISTS generated_by_ai BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE epics
    ADD COLUMN IF NOT EXISTS generated_by_ai BOOLEAN NOT NULL DEFAULT false;

-- Lets the UI show "AI analysis in progress / failed, retry" instead of
-- silently looking like a project with no plan at all. 'completed' is the
-- default (not 'none') so every project created before this migration —
-- and every manually-created project with no AI step at all — reads as
-- "nothing pending", not as a failure needing attention.
ALTER TABLE projects
    ADD COLUMN IF NOT EXISTS ai_analysis_status VARCHAR(20) NOT NULL DEFAULT 'completed'
        CHECK (ai_analysis_status IN ('pending', 'processing', 'completed', 'failed')),
    ADD COLUMN IF NOT EXISTS ai_analysis_error TEXT;
