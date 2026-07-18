import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { decrypt } from '../services/encryption.service.js';
import { getLeadgenLead, parseSignedRequest } from '../services/meta.service.js';
import { ingestLead } from '../services/metaLeads.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

// Meta calls this once when the webhook subscription is configured/
// changed in the App dashboard — echo hub.challenge back only if
// hub.verify_token matches what we generated, proving to Meta we control
// this endpoint without exposing anything guessable.
export const verifyWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token && env.meta.webhookVerifyToken && token === env.meta.webhookVerifyToken) {
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
};

function isValidSignature(req) {
  const signature = req.headers['x-hub-signature-256'];
  if (!signature || !env.meta.appSecret || !req.rawBody) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', env.meta.appSecret).update(req.rawBody).digest('hex');
  // Constant-time compare — a plain === on a signature check is a timing
  // side-channel, same reasoning as any other HMAC verification in this
  // app's auth code.
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function processLeadgenChange(value) {
  const { rows: pageRows } = await query(`SELECT * FROM meta_pages WHERE page_id = $1`, [value.page_id]);
  const page = pageRows[0];
  if (!page) throw new Error(`No connected page found for page_id ${value.page_id}`);

  const { rows: tokenRows } = await query(
    `SELECT encrypted_token FROM meta_tokens WHERE meta_account_id = $1 AND token_type = 'page' AND page_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [page.meta_account_id, page.page_id]
  );
  if (!tokenRows[0]) throw new Error(`No stored access token for page_id ${value.page_id}`);
  const pageAccessToken = decrypt(tokenRows[0].encrypted_token);

  const { rows: formRows } = await query(`SELECT * FROM meta_lead_forms WHERE form_id = $1`, [value.form_id]);
  const form = formRows[0] || null;

  const rawLead = await getLeadgenLead(value.leadgen_id, pageAccessToken);
  await ingestLead(rawLead, { pageDbId: page.id, formDbId: form?.id || null, userId: null });
}

// Responds fast (Meta requires a quick ack and will retry aggressively
// otherwise) — the event is durably logged to meta_webhook_events before
// anything else happens, so a crash mid-processing never silently loses
// the delivery; it just sits there with processed=false for a manual
// retry, matching this app's documented stance against a real job queue
// for its current scale (see automation.service.js).
export const receiveWebhook = asyncHandler(async (req, res) => {
  const signatureValid = isValidSignature(req);
  const body = req.body || {};

  const { rows: eventRows } = await query(
    `INSERT INTO meta_webhook_events (object_type, event_type, payload, signature_valid)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [body.object || 'unknown', 'leadgen', JSON.stringify(body), signatureValid]
  );
  const eventId = eventRows[0].id;

  res.sendStatus(200);

  if (!signatureValid) {
    await query('UPDATE meta_webhook_events SET error = $2 WHERE id = $1', [eventId, 'Invalid signature — not processed.']);
    return;
  }

  try {
    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        if (change.field === 'leadgen') {
          await processLeadgenChange(change.value);
        }
      }
    }
    await query('UPDATE meta_webhook_events SET processed = true, processed_at = now() WHERE id = $1', [eventId]);
  } catch (err) {
    console.error('[meta webhook] processing failed:', err);
    await query('UPDATE meta_webhook_events SET error = $2, processed_at = now() WHERE id = $1', [eventId, err.message]);
  }
});

// Meta's "Data Deletion Request Callback" (App Dashboard -> Settings ->
// Basic -> Data Deletion). Meta POSTs a signed_request identifying which
// Facebook user is asking for their data to be removed — this deletes
// that user's meta_accounts row, which cascades (via the existing FK
// chain) to its tokens/businesses/pages/ad accounts/campaigns/ad
// sets/ads/insights/lead forms. Deliberately scoped to the connection
// itself, not meta_leads — those are this business's own CRM contact
// records from Lead Ads submissions, a separate data relationship from
// "data this app holds about the person who logged in," and Meta's
// requirement is about the latter.
export const handleDataDeletion = asyncHandler(async (req, res) => {
  let metaUserId;
  try {
    const data = parseSignedRequest(req.body?.signed_request);
    metaUserId = data.user_id;
    if (!metaUserId) throw new Error('signed_request has no user_id.');
  } catch (err) {
    throw new ApiError(400, `Invalid data deletion request: ${err.message}`);
  }

  const { rows: deletedRows } = await query(`DELETE FROM meta_accounts WHERE meta_user_id = $1 RETURNING id`, [
    metaUserId,
  ]);

  const confirmationCode = crypto.randomBytes(16).toString('hex');
  await query(
    `INSERT INTO meta_data_deletion_requests (meta_user_id, confirmation_code, accounts_deleted) VALUES ($1, $2, $3)`,
    [metaUserId, confirmationCode, deletedRows.length]
  );

  // Points at the React app's own status page (not a server-rendered one)
  // so this and the public /data-deletion instructions page share one
  // visual design instead of two different-looking implementations of the
  // same "here's what happened to your data" concept.
  res.json({
    url: `${env.clientUrl}/data-deletion-status/${confirmationCode}`,
    confirmation_code: confirmationCode,
  });
});

// JSON, not HTML — consumed by the React status page (DataDeletionStatusPage.tsx).
// Public/unauthenticated by design, same as the callback above: whoever Meta
// (or the user, via Meta's own "View Removal Request Status" UI) sends here
// has no login of their own to present.
export const getDataDeletionStatus = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT accounts_deleted, requested_at FROM meta_data_deletion_requests WHERE confirmation_code = $1`,
    [req.params.code]
  );
  const record = rows[0];
  res.json(
    record
      ? { found: true, accountsDeleted: record.accounts_deleted, requestedAt: record.requested_at }
      : { found: false }
  );
});

// Small, stable, public config surface for the two React pages above —
// keeps the support email / privacy policy link defined once (server env)
// instead of duplicated into client env files where the two could drift.
export const getDataDeletionInfo = asyncHandler(async (req, res) => {
  res.json({ supportEmail: env.meta.supportEmail, privacyPolicyUrl: env.meta.privacyPolicyUrl });
});
