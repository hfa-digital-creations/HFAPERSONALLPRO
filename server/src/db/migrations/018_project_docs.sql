-- Nested project documentation ("Docs/Wiki" from the Work OS spec) -
-- distinct from the org-wide Knowledge base (Phase 2), which indexes
-- *generated* documents like proposals/invoices for semantic search. These
-- are hand-written pages that live inside a project, e.g. meeting notes,
-- SOPs, technical specs. No realtime co-editing (CRDT/OT is a real
-- distributed-systems problem, not something to fake with a text field) -
-- last-write-wins with a version snapshot on every save instead.
CREATE TABLE IF NOT EXISTS project_docs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    parent_doc_id UUID REFERENCES project_docs(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    sort_order INT NOT NULL DEFAULT 0,
    -- Tracks the most recent knowledge_chunks entry for this doc so an
    -- edit can replace it instead of leaving a stale duplicate behind on
    -- every save.
    knowledge_document_id UUID REFERENCES documents(id) ON DELETE SET NULL,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS project_doc_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    doc_id UUID NOT NULL REFERENCES project_docs(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    edited_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_docs_project_id ON project_docs(project_id);
CREATE INDEX IF NOT EXISTS idx_project_docs_parent_doc_id ON project_docs(parent_doc_id);
CREATE INDEX IF NOT EXISTS idx_project_doc_versions_doc_id ON project_doc_versions(doc_id);
