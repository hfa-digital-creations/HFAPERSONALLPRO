import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { encrypt, decrypt } from '../services/encryption.service.js';
import {
  getOAuthDialogUrl,
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  getMe,
  getPages,
  getBusinesses,
  getAdAccounts,
  getPageLeadForms,
  subscribePageToWebhook,
  getFormLeads,
} from '../services/meta.service.js';
import { ingestLead } from '../services/metaLeads.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

// A purpose-scoped, short-lived JWT reused as the OAuth `state` param —
// carries which user initiated the connect flow across the redirect to
// Meta and back, since /crm/meta/callback is a plain browser GET (Meta
// calling us) with no Authorization header to run through requireAuth.
// Signed with the same JWT_ACCESS_SECRET this app already has (a
// differently-scoped token type, distinguished by its own `purpose`
// claim) rather than inventing a new secret for one narrow use.
function signOAuthState(userId) {
  return jwt.sign({ purpose: 'meta_oauth_state', userId }, env.jwt.accessSecret, { expiresIn: '10m' });
}

function verifyOAuthState(state) {
  const payload = jwt.verify(state, env.jwt.accessSecret);
  if (payload.purpose !== 'meta_oauth_state' || !payload.userId) {
    throw new Error('Invalid OAuth state');
  }
  return payload.userId;
}

// Exported so metaCampaigns.controller.js can log its own sync runs
// through the same one shared function, instead of duplicating it.
export async function logSync(metaAccountId, syncType, status, details) {
  await query(
    `INSERT INTO meta_sync_logs (meta_account_id, sync_type, status, details, finished_at) VALUES ($1,$2,$3,$4, now())`,
    [metaAccountId, syncType, status, details]
  );
}

export const getConnectUrl = asyncHandler(async (req, res) => {
  if (!env.meta.appId || !env.meta.appSecret || !env.meta.redirectUri) {
    throw new ApiError(503, 'Meta Ads is not configured — set META_APP_ID, META_APP_SECRET, and META_REDIRECT_URI.');
  }
  const state = signOAuthState(req.user.id);
  res.json({ url: getOAuthDialogUrl(state) });
});

// Not behind requireAuth — Meta calls this directly as a browser redirect
// with no Authorization header. The signed `state` param is what
// authenticates which user this belongs to instead.
export const handleCallback = asyncHandler(async (req, res) => {
  // This is a browser landing straight from facebook.com — always send the
  // person back into the app with a readable message, never a raw JSON error.
  const backToApp = (message) => res.redirect(`${env.clientUrl}/crm?tab=meta&error=${encodeURIComponent(message)}`);

  if (req.query.error) {
    // e.g. the user pressed "Cancel" / didn't grant access on Meta's screen.
    return backToApp(String(req.query.error_description || req.query.error_reason || req.query.error).replace(/\+/g, ' '));
  }
  const parsed = z.object({ code: z.string().min(1), state: z.string().min(1) }).safeParse(req.query);
  if (!parsed.success) return backToApp('Meta did not return a login code — please try connecting again.');
  const { code, state } = parsed.data;

  let userId;
  try {
    userId = verifyOAuthState(state);
  } catch {
    return backToApp('This Meta login link expired (they last 10 minutes) — please click Connect again.');
  }

  let metaAccountId;
  try {
    const shortLivedToken = await exchangeCodeForToken(code);
    const { accessToken: userToken, expiresInSeconds } = await exchangeForLongLivedToken(shortLivedToken);
    const { metaUserId, name } = await getMe(userToken);

    const { rows: accountRows } = await query(
      `INSERT INTO meta_accounts (user_id, meta_user_id, name, status, connected_at)
       VALUES ($1, $2, $3, 'active', now())
       ON CONFLICT (meta_user_id) DO UPDATE SET name = EXCLUDED.name, status = 'active', connected_at = now()
       RETURNING id`,
      [userId, metaUserId, name]
    );
    metaAccountId = accountRows[0].id;

    const tokenExpiresAt = expiresInSeconds ? new Date(Date.now() + expiresInSeconds * 1000) : null;
    await query(
      `INSERT INTO meta_tokens (meta_account_id, token_type, encrypted_token, expires_at) VALUES ($1, 'user', $2, $3)`,
      [metaAccountId, encrypt(userToken), tokenExpiresAt]
    );

    const businesses = await getBusinesses(userToken).catch(() => []);
    const businessDbIdByMetaId = new Map();
    for (const b of businesses) {
      const { rows } = await query(
        `INSERT INTO meta_businesses (meta_account_id, business_id, name) VALUES ($1,$2,$3)
         ON CONFLICT (business_id) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [metaAccountId, b.businessId, b.name]
      );
      businessDbIdByMetaId.set(b.businessId, rows[0].id);
    }

    const adAccounts = await getAdAccounts(userToken).catch(() => []);
    for (const a of adAccounts) {
      await query(
        `INSERT INTO meta_ad_accounts (meta_account_id, ad_account_id, name, currency, timezone, status)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (ad_account_id) DO UPDATE SET name = EXCLUDED.name, currency = EXCLUDED.currency, timezone = EXCLUDED.timezone, status = EXCLUDED.status`,
        [metaAccountId, a.adAccountId, a.name, a.currency, a.timezone, a.status]
      );
    }

    const pages = await getPages(userToken);
    for (const p of pages) {
      const { rows: pageRows } = await query(
        `INSERT INTO meta_pages (meta_account_id, page_id, name, category, instagram_business_account_id, connected_at)
         VALUES ($1,$2,$3,$4,$5, now())
         ON CONFLICT (page_id) DO UPDATE SET name = EXCLUDED.name, category = EXCLUDED.category, instagram_business_account_id = EXCLUDED.instagram_business_account_id
         RETURNING id`,
        [metaAccountId, p.pageId, p.name, p.category, p.instagramBusinessAccountId]
      );
      const pageDbId = pageRows[0].id;

      await query(`INSERT INTO meta_tokens (meta_account_id, token_type, page_id, encrypted_token) VALUES ($1, 'page', $2, $3)`, [
        metaAccountId,
        p.pageId,
        encrypt(p.accessToken),
      ]);

      const forms = await getPageLeadForms(p.pageId, p.accessToken).catch(() => []);
      for (const f of forms) {
        await query(
          `INSERT INTO meta_lead_forms (page_id, form_id, name, status, questions, synced_at)
           VALUES ($1,$2,$3,$4,$5, now())
           ON CONFLICT (form_id) DO UPDATE SET name = EXCLUDED.name, status = EXCLUDED.status, questions = EXCLUDED.questions, synced_at = now()`,
          [pageDbId, f.formId, f.name, f.status, JSON.stringify(f.questions)]
        );
      }

      try {
        await subscribePageToWebhook(p.pageId, p.accessToken);
        await query('UPDATE meta_pages SET webhook_subscribed = true WHERE id = $1', [pageDbId]);
      } catch (err) {
        // Not fatal to the connect flow — the page/forms are still usable
        // via manual sync even if the webhook subscription call itself
        // failed (e.g. a permission not yet granted); left false so the
        // dashboard can surface it honestly instead of pretending it worked.
        console.error(`[meta] failed to subscribe page ${p.pageId} to webhook:`, err.message);
      }
    }

    await logSync(metaAccountId, 'connect', 'success', `Connected ${pages.length} page(s), ${adAccounts.length} ad account(s).`);
  } catch (err) {
    if (metaAccountId) await logSync(metaAccountId, 'connect', 'failed', err.message);
    console.error('[meta] OAuth connect failed:', err);
    return res.redirect(`${env.clientUrl}/crm?tab=meta&error=${encodeURIComponent(err.message)}`);
  }

  res.redirect(`${env.clientUrl}/crm?tab=meta&connected=1`);
});

export const listAccounts = asyncHandler(async (req, res) => {
  const [accounts, pages, adAccounts, forms] = await Promise.all([
    // last_campaign_sync_at/last_campaign_sync_status let the client show
    // "last synced X ago" and a stale/failed warning on the Campaigns
    // tab — previously nothing surfaced sync freshness or a silently
    // expired token at all (see metaCampaignSync.job.js's own comment).
    query(
      `SELECT a.*,
              (SELECT started_at FROM meta_sync_logs WHERE meta_account_id = a.id AND sync_type = 'campaigns' ORDER BY started_at DESC LIMIT 1) AS last_campaign_sync_at,
              (SELECT status FROM meta_sync_logs WHERE meta_account_id = a.id AND sync_type = 'campaigns' ORDER BY started_at DESC LIMIT 1) AS last_campaign_sync_status
       FROM meta_accounts a ORDER BY a.connected_at DESC`
    ),
    query(
      `SELECT p.*, b.name AS business_name FROM meta_pages p LEFT JOIN meta_businesses b ON b.id = p.business_id ORDER BY p.connected_at DESC`
    ),
    query(`SELECT * FROM meta_ad_accounts ORDER BY connected_at DESC`),
    query(
      `SELECT f.*, p.page_id AS meta_page_id FROM meta_lead_forms f JOIN meta_pages p ON p.id = f.page_id ORDER BY f.synced_at DESC`
    ),
  ]);
  res.json({ accounts: accounts.rows, pages: pages.rows, adAccounts: adAccounts.rows, leadForms: forms.rows });
});

export const disconnectAccount = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `UPDATE meta_accounts SET status = 'revoked' WHERE id = $1 RETURNING *`,
    [req.params.id]
  );
  if (!rows[0]) throw new ApiError(404, 'Meta account not found');
  res.json({ account: rows[0] });
});

export const syncPageLeads = asyncHandler(async (req, res) => {
  const { rows: pageRows } = await query(`SELECT * FROM meta_pages WHERE id = $1`, [req.params.pageId]);
  const page = pageRows[0];
  if (!page) throw new ApiError(404, 'Page not found');

  const { rows: tokenRows } = await query(
    `SELECT encrypted_token FROM meta_tokens WHERE meta_account_id = $1 AND token_type = 'page' AND page_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [page.meta_account_id, page.page_id]
  );
  if (!tokenRows[0]) throw new ApiError(404, 'No stored access token for this page — reconnect the Meta account.');
  const pageAccessToken = decrypt(tokenRows[0].encrypted_token);

  const { rows: forms } = await query(`SELECT * FROM meta_lead_forms WHERE page_id = $1`, [page.id]);

  let totalSynced = 0;
  try {
    for (const form of forms) {
      const leads = await getFormLeads(form.form_id, pageAccessToken);
      for (const rawLead of leads) {
        await ingestLead(rawLead, { pageDbId: page.id, formDbId: form.id, userId: req.user.id, triggerWelcome: false });
        totalSynced += 1;
      }
    }
    await logSync(page.meta_account_id, 'manual', 'success', `Synced ${totalSynced} lead(s) across ${forms.length} form(s) for page "${page.name}".`);
  } catch (err) {
    await logSync(page.meta_account_id, 'manual', 'failed', err.message);
    throw new ApiError(502, `Manual sync failed: ${err.message}`);
  }

  res.json({ synced: totalSynced });
});
