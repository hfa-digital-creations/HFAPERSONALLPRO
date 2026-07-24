-- Keeps WhatsApp's own display name (often a nickname/emoji username, not
-- a real name — e.g. "VAAH7TH 🐏") separate from clients.name, which now
-- holds only the real name the lead actually gives in conversation via
-- save_lead_details. Previously the WhatsApp push name was used to
-- pre-fill clients.name at lead creation, then silently overwritten —
-- losing the original WhatsApp identity and showing a placeholder-looking
-- "name" until the lead volunteered a real one.
ALTER TABLE clients ADD COLUMN IF NOT EXISTS whatsapp_name VARCHAR(150);
