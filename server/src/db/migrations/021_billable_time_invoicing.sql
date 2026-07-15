-- Lets billable tracked time become a real invoice. A project needs an
-- hourly rate to convert minutes into money — no per-user rate concept
-- exists yet (that's an HR-linked feature of its own), so this is a
-- simple, honest "this project bills at ₹X/hour" model, matching how a
-- lot of small agencies actually price project work.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(10, 2);

-- Tracks which invoice (if any) a time entry has already been billed
-- through, so the same tracked minutes can't be invoiced twice.
ALTER TABLE time_entries ADD COLUMN IF NOT EXISTS invoice_id UUID REFERENCES invoices(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_time_entries_invoice_id ON time_entries(invoice_id);
