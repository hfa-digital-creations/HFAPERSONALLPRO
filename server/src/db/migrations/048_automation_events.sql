-- Phase 61: n8n integration. No outbound webhook/event-bus infrastructure
-- existed anywhere in this app before this — every event fired by
-- automationEvents.service.js#fireAutomationEvent() gets logged here
-- regardless of whether n8n itself received it, so the Automation page's
-- "Recent Events" list has something real to show without depending on
-- n8n's own execution log being reachable (and so a delivery failure is
-- visible here rather than silently swallowed, the same discipline
-- whatsapp_messages.status/error already follows for Meta API sends).
CREATE TABLE IF NOT EXISTS automation_event_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(50) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    delivered BOOLEAN NOT NULL DEFAULT false,
    error TEXT,
    fired_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_automation_event_log_fired_at ON automation_event_log(fired_at DESC);
CREATE INDEX IF NOT EXISTS idx_automation_event_log_event_type ON automation_event_log(event_type);
