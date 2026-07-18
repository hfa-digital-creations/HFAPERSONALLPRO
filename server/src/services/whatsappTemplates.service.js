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

// A second, distinct slot from the welcome/follow-up one above (Phase
// 59) — an executive report going to the business owner is different
// enough in content from a lead-facing message that a real Meta
// template submission for it would be its own template, not the same
// one repurposed.
export async function getReportTemplate() {
  const { rows } = await query(`SELECT name, language_code AS "languageCode" FROM whatsapp_templates WHERE is_report_template = true LIMIT 1`);
  return rows[0] || null;
}

// Upsert on (name, language_code) — re-registering the same template
// just updates its flags rather than erroring on a duplicate. Setting a
// new welcome or report template un-sets any previous one of that same
// kind first, so at most one of each ever exists.
export async function upsertTemplate({ name, languageCode = 'en_US', isWelcomeTemplate = false, isReportTemplate = false }) {
  if (isWelcomeTemplate) {
    await query(`UPDATE whatsapp_templates SET is_welcome_template = false WHERE is_welcome_template = true`);
  }
  if (isReportTemplate) {
    await query(`UPDATE whatsapp_templates SET is_report_template = false WHERE is_report_template = true`);
  }
  const { rows } = await query(
    `INSERT INTO whatsapp_templates (name, language_code, is_welcome_template, is_report_template)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (name, language_code) DO UPDATE SET is_welcome_template = EXCLUDED.is_welcome_template, is_report_template = EXCLUDED.is_report_template
     RETURNING *`,
    [name, languageCode, isWelcomeTemplate, isReportTemplate]
  );
  return rows[0];
}
