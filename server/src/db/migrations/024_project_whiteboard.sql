-- One infinite-canvas whiteboard per project. Sticky notes, shapes, and
-- freehand strokes are all just elements in one JSON array — simplest
-- realistic sync model is whole-array replace-on-save with a socket
-- broadcast, not true CRDT collaborative editing (the same trade-off
-- Phase 18 made for project docs: last-write-wins, not real-time
-- character-level merge, since that's a genuine distributed-systems
-- problem out of scope here).
CREATE TABLE IF NOT EXISTS project_whiteboards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
    elements JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
