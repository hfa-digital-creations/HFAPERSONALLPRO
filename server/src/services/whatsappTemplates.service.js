import { query } from '../config/db.js';

// Not a template builder — Meta's own dashboard is where a template
// actually gets created and submitted for review. This just records
// which already-approved template name the app should use, so the rest
// of the app doesn't need to know Meta's template-approval workflow.
export async function listTemplates() {
  const { rows } = await query(`SELECT * FROM whatsapp_templates ORDER BY created_at DESC`);
  return rows;
}

export async function getWelcomeTemplate() {
  const { rows } = await query(`SELECT name, language_code AS "languageCode" FROM whatsapp_templates WHERE is_welcome_template = true LIMIT 1`);
  return rows[0] || null;
}

// Upsert on (name, language_code) — re-registering the same template
// just updates its welcome-flag rather than erroring on a duplicate.
// Only one template can be the welcome template at a time; setting a new
// one un-sets any previous one in the same statement's WHERE, avoiding a
// separate "clear old flag" round trip.
export async function upsertTemplate({ name, languageCode = 'en_US', isWelcomeTemplate = false }) {
  if (isWelcomeTemplate) {
    await query(`UPDATE whatsapp_templates SET is_welcome_template = false WHERE is_welcome_template = true`);
  }
  const { rows } = await query(
    `INSERT INTO whatsapp_templates (name, language_code, is_welcome_template)
     VALUES ($1, $2, $3)
     ON CONFLICT (name, language_code) DO UPDATE SET is_welcome_template = EXCLUDED.is_welcome_template
     RETURNING *`,
    [name, languageCode, isWelcomeTemplate]
  );
  return rows[0];
}
