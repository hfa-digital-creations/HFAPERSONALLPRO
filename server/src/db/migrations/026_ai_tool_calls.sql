-- Backs the AI CEO tool-calling orchestrator's destructive-action
-- confirmation flow (Phase 28). When the LLM proposes a destructive tool
-- call (e.g. delete_task), the orchestrator does NOT execute it — it
-- persists one row here and returns a "pending_confirmation" response
-- instead. The client shows a confirmation dialog (reusing the existing
-- confirmAction() pattern) and POSTs back to /ai/chat/confirm with
-- approved:true/false. On approval, the handler runs using tool_args from
-- THIS row, never anything re-sent by the client — that's what makes the
-- confirmationId a meaningful security boundary rather than just UX.
CREATE TABLE IF NOT EXISTS ai_pending_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tool_name VARCHAR(100) NOT NULL,
    tool_args JSONB NOT NULL DEFAULT '{}'::jsonb,
    tool_call_raw JSONB NOT NULL,
    summary TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_ai_pending_actions_conversation ON ai_pending_actions(conversation_id);
