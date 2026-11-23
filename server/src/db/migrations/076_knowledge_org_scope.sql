-- Fixes a real cross-tenant gap: documents/knowledge_chunks (the RAG
-- knowledge base — proposals, invoices, project docs, marketing content,
-- research reports) had NO organization_id at all, and searchKnowledge()
-- had no org filter — any organization's semantic search could surface
-- another organization's business data. knowledge_chunks itself needs no
-- new column since it's always reached via a documents join.
ALTER TABLE documents
    ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE SET NULL;

-- Backfill from whichever linked source row already carries an
-- organization_id, in priority order: the source proposal/invoice/client
-- directly, then content_items/research_reports (never org-scoped
-- themselves — Marketing/Research stayed on the per-user feature-toggle
-- system, see migration 070's own note) via their creator's own
-- organization, then documents.created_by directly as a last resort.
-- Existing rows that resolve to no organization at all (e.g. created by
-- a since-deleted user) stay NULL — invisible to every org-scoped
-- search, not attributed to the wrong tenant by a guess.
UPDATE documents d SET organization_id = sub.org_id
FROM (
    SELECT d2.id,
        COALESCE(
            p.organization_id,
            i.organization_id,
            c.organization_id,
            ci_user.organization_id,
            rr_user.organization_id,
            d_user.organization_id
        ) AS org_id
    FROM documents d2
    LEFT JOIN proposals p ON p.id = d2.proposal_id
    LEFT JOIN invoices i ON i.id = d2.invoice_id
    LEFT JOIN clients c ON c.id = d2.client_id
    LEFT JOIN content_items ci ON ci.id = d2.content_item_id
    LEFT JOIN users ci_user ON ci_user.id = ci.created_by
    LEFT JOIN research_reports rr ON rr.id = d2.research_report_id
    LEFT JOIN users rr_user ON rr_user.id = rr.created_by
    LEFT JOIN users d_user ON d_user.id = d2.created_by
) sub
WHERE d.id = sub.id AND d.organization_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_documents_organization_id ON documents(organization_id);
