-- Marketing plans schedule WhatsApp broadcasts and YouTube content too.
ALTER TABLE content_items DROP CONSTRAINT IF EXISTS content_items_platform_check;
ALTER TABLE content_items ADD CONSTRAINT content_items_platform_check
  CHECK (platform IN ('instagram', 'facebook', 'linkedin', 'google', 'youtube', 'whatsapp', 'general'));
