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

  res.json({
    url: `${req.protocol}://${req.get('host')}/api/webhooks/meta/data-deletion-status?id=${confirmationCode}`,
    confirmation_code: confirmationCode,
  });
});

// The page Meta links a user to (from the response above, or from its own
// "View Removal Request Status" UI) to confirm the deletion actually
// happened — public, unauthenticated by design, same as the callback
// itself. Plain server-rendered HTML: this status check has no reason to
// round-trip through the client SPA.
export const getDataDeletionStatus = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT accounts_deleted, requested_at FROM meta_data_deletion_requests WHERE confirmation_code = $1`,
    [req.query.id]
  );
  const record = rows[0];

  res.type('html').send(`<!doctype html>
<html>
<head><meta charset="utf-8"><title>Data Deletion Status</title>
<style>body{font-family:system-ui,sans-serif;max-width:480px;margin:80px auto;padding:0 20px;color:#1a1a1a}
h1{font-size:1.25rem}.ok{color:#0a7a3d}.err{color:#b91c1c}</style></head>
<body>
${
  record
    ? `<h1 class="ok">Data deletion completed</h1>
       <p>Requested: ${new Date(record.requested_at).toUTCString()}</p>
       <p>${record.accounts_deleted > 0 ? 'The associated Meta account and all its connected data were deleted.' : 'No connected account was found for this request — there was nothing to delete.'}</p>`
    : `<h1 class="err">Request not found</h1><p>No deletion request matches this confirmation code.</p>`
}
</body></html>`);
});
