import { query } from '../config/db.js';

// Single-tenant admin settings — one row, enforced at the DB level by
// workspace_settings.id being a boolean CHECKed to true (043_whatsapp_
// conversations.sql). Both the follow-up-automation job (a later phase)
// and the WhatsApp conversation agent read the mode through this one
// function — matches this app's "one shared place" convention already
// used for ingestLead()/notifyUser()/fetchMetaLeadsDashboard().
export async function getWhatsappAutonomyMode() {
  const { rows } = await query(`SELECT whatsapp_autonomy_mode FROM workspace_settings LIMIT 1`);
  return rows[0]?.whatsapp_autonomy_mode || 'fully_autonomous';
}

export async function setWhatsappAutonomyMode(mode) {
  const { rows } = await query(
    `UPDATE workspace_settings SET whatsapp_autonomy_mode = $1, updated_at = now() RETURNING *`,
    [mode]
  );
  return rows[0];
}

// A deliberately separate toggle from whatsapp_autonomy_mode — sending
// a real priced quotation automatically is a bigger real-world
// consequence than an autonomous chat reply, so it's controlled on its
// own (059_ai_quotations.sql), now defaulting to auto_send so quotes
// generated during calls/chats go out automatically.
export async function getQuotationSendMode() {
  const { rows } = await query(`SELECT quotation_send_mode FROM workspace_settings LIMIT 1`);
  return rows[0]?.quotation_send_mode || 'auto_send';
}

export async function setQuotationSendMode(mode) {
  const { rows } = await query(
    `UPDATE workspace_settings SET quotation_send_mode = $1, updated_at = now() RETURNING *`,
    [mode]
  );
  return rows[0];
}

// Controls whether the AI-generated WhatsApp quotation PDF
// (quotationGenerator.service.js) adds GST at all, and at what rate —
// separate from a manually-created proposal's own taxRate field, which
// stays a free input on that form.
export async function getGstSettings() {
  const { rows } = await query(`SELECT gst_enabled AS enabled, gst_percentage AS percentage FROM workspace_settings LIMIT 1`);
  return rows[0] || { enabled: true, percentage: 18 };
}

export async function setGstSettings({ enabled, percentage }) {
  const { rows } = await query(
    `UPDATE workspace_settings SET gst_enabled = $1, gst_percentage = $2, updated_at = now() RETURNING *`,
    [enabled, percentage]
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
