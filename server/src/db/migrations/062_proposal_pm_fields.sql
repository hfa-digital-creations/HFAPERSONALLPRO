-- Supports the AI quotation generator thinking like a project manager:
-- fitting (or explicitly scoping down) the recommended plan to the
-- lead's stated budget, and giving the PDF real project-manager content
-- (timeline, plan tier, concrete deliverables) instead of just a price
-- list. All nullable — a manually-created proposal has none of this and
-- the PDF template already renders each section conditionally.
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS budget_fit VARCHAR(20)
    CHECK (budget_fit IN ('within_budget', 'reduced_to_fit', 'minimum_viable', 'budget_unclear'));
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS budget_note TEXT;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS project_timeline TEXT;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS deliverables JSONB NOT NULL DEFAULT '[]'::jsonb;
