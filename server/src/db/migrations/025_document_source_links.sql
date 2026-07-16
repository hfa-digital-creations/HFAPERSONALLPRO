-- Marketing content and research reports get indexed into the knowledge
-- base (documents/knowledge_chunks) same as proposals/invoices, but until
-- now had no FK back to their source row — deleting a content item or
-- research report left its indexed copy searchable forever. Mirrors the
-- proposal_id/invoice_id pattern already on documents (006_knowledge.sql).
ALTER TABLE documents ADD COLUMN IF NOT EXISTS content_item_id UUID REFERENCES content_items(id) ON DELETE CASCADE;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS research_report_id UUID REFERENCES research_reports(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_documents_content_item_id ON documents(content_item_id);
CREATE INDEX IF NOT EXISTS idx_documents_research_report_id ON documents(research_report_id);
