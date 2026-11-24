-- How much speech from each side the stereo call recording holds
-- (left channel = client, right channel = AI agent).
ALTER TABLE sales_calls ADD COLUMN IF NOT EXISTS recording_client_seconds integer;
ALTER TABLE sales_calls ADD COLUMN IF NOT EXISTS recording_agent_seconds integer;
