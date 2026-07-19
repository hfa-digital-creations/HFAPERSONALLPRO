import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.resolve(__dirname, '../../../docs/n8n-templates');

// Backs the Automation page's "Recent Events" list — every event
// automationEvents.service.js#fireAutomationEvent() has fired, whether
// or not n8n itself actually received it (delivered/error columns make
// a silent delivery failure visible here instead of only discoverable
// by going looking for it, the same discipline whatsapp_messages
// already follows for Meta API sends).
export const listRecentEvents = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT id, event_type, payload, delivered, error, fired_at
     FROM automation_event_log ORDER BY fired_at DESC LIMIT 25`
  );
  res.json({ events: rows });
});

// Manual-import path (Phase 61) — n8n's own "Import from File" reads
// this directly, zero n8n-API code needed. A one-click "import via n8n's
// REST API" is real, deliberately deferred follow-up work, not built yet.
const TEMPLATES = {
  'client-payment-automation': 'client-payment-automation.json',
};

export const downloadTemplate = asyncHandler(async (req, res) => {
  const filename = TEMPLATES[req.params.templateId];
  if (!filename) throw new ApiError(404, 'Unknown template');
  const filePath = path.join(TEMPLATES_DIR, filename);
  if (!fs.existsSync(filePath)) throw new ApiError(404, 'Template file not found');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.set('Content-Type', 'application/json');
  res.send(fs.readFileSync(filePath, 'utf8'));
});
