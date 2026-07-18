import { query } from '../config/db.js';

// Single-tenant admin settings — one row, enforced at the DB level by
// workspace_settings.id being a boolean CHECKed to true (043_whatsapp_
// conversations.sql). Both the follow-up-automation job (a later phase)
// and the WhatsApp conversation agent read the mode through this one
// function — matches this app's "one shared place" convention already
// used for ingestLead()/notifyUser()/fetchMetaLeadsDashboard().
export async function getWhatsappAutonomyMode() {
  const { rows } = await query(`SELECT whatsapp_autonomy_mode FROM workspace_settings LIMIT 1`);
  return rows[0]?.whatsapp_autonomy_mode || 'draft_and_approve';
}

export async function setWhatsappAutonomyMode(mode) {
  const { rows } = await query(
    `UPDATE workspace_settings SET whatsapp_autonomy_mode = $1, updated_at = now() RETURNING *`,
    [mode]
  );
  return rows[0];
}

export async function getExecutiveReportSettings() {
  const { rows } = await query(
    `SELECT executive_report_phone AS phone, executive_report_time AS time, executive_report_last_sent_date AS "lastSentDate" FROM workspace_settings LIMIT 1`
  );
  return rows[0] || { phone: null, time: '18:00', lastSentDate: null };
}

export async function setExecutiveReportSettings({ phone, time }) {
  const { rows } = await query(
    `UPDATE workspace_settings SET executive_report_phone = $1, executive_report_time = $2, updated_at = now() RETURNING *`,
    [phone, time]
  );
  return rows[0];
}
