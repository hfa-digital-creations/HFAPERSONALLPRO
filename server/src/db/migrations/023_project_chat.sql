-- Project-level realtime chat, distinct from per-task comment threads
-- (Phase 14). A flat channel per project, not a full multi-channel/thread
-- system — the workspace- and channel-based chat from the original spec
-- is a bigger, separate feature; this is the scoped, real version that
-- fits what the app actually needs: one place per project for the team to
-- talk that isn't tied to a specific task.
CREATE TABLE IF NOT EXISTS project_chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    author_id UUID REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_project_chat_messages_project_id ON project_chat_messages(project_id);
