import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { query } from '../config/db.js';
import { encrypt } from '../services/encryption.service.js';
import {
  getOAuthDialogUrl,
  exchangeCodeForToken,
  getMe,
  listOwnedWabas,
  listPhoneNumbers,
  setDefaultPhoneNumber,
  clearDefaultForAccount,
  subscribeWabaToApp,
} from '../services/whatsapp.service.js';
import { getBusinesses } from '../services/meta.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

// Same short-lived-JWT-as-OAuth-state approach as metaAuth.controller.js's
// signOAuthState — a distinct `purpose` claim (not reused verbatim) so a
// Meta Ads state token could never be replayed against this callback or
// vice versa.
function signOAuthState(userId) {
  return jwt.sign({ purpose: 'whatsapp_oauth_state', userId }, env.jwt.accessSecret, { expiresIn: '10m' });
}

function verifyOAuthState(state) {
  const payload = jwt.verify(state, env.jwt.accessSecret);
  if (payload.purpose !== 'whatsapp_oauth_state' || !payload.userId) {
    throw new Error('Invalid OAuth state');
  }
  return payload.userId;
}

export const getConnectUrl = asyncHandler(async (req, res) => {
  if (!env.meta.appId || !env.meta.appSecret || !env.whatsapp.redirectUri) {
    throw new ApiError(503, 'WhatsApp is not configured — set META_APP_ID, META_APP_SECRET, and WHATSAPP_REDIRECT_URI.');
  }
  const state = signOAuthState(req.user.id);
  res.json({ url: getOAuthDialogUrl(state) });
});

// Not behind requireAuth — Meta redirects the browser here directly with
// no Authorization header; the signed `state` param ties this back to
// the right user, same pattern as metaAuth.controller.js#handleCallback.
export const handleCallback = asyncHandler(async (req, res) => {
  const { code, state } = z.object({ code: z.string(), state: z.string() }).parse(req.query);

  let userId;
  try {
    userId = verifyOAuthState(state);
  } catch {
    throw new ApiError(400, 'Invalid or expired OAuth state — please try connecting again.');
  }

  let connectedWabas = 0;
  let connectedNumbers = 0;
  try {
    const accessToken = await exchangeCodeForToken(code);
    // WhatsApp Cloud API system-user tokens from Embedded Signup/classic
    // OAuth with whatsapp_business_management scope are already
    // long-lived — no separate exchangeForLongLivedToken step needed
    // (unlike Meta Ads' user-login token, confirmed in whatsapp.service.js).
    await getMe(accessToken); // fails fast here if the token/scopes are bad, before any writes

    // Global, not per-WABA — index === 0 here used to mean "first number
    // of *this* WABA," so connecting a second Business Account (as
    // happened live: a Test WhatsApp Business Account alongside the
    // real H F A Digital Creations one) marked a phone number default
    // in *each* account, leaving getDefaultPhoneNumberWithToken() to
    // pick whichever token row happened to sort first — unpredictable,
    // and in practice landed on the test account instead of the real one.
    let hasDefaultPhoneNumber = (
      await query(`SELECT EXISTS(SELECT 1 FROM whatsapp_phone_numbers WHERE is_default = true) AS exists`)
    ).rows[0].exists;

    const businesses = await getBusinesses(accessToken).catch(() => []);
    for (const business of businesses) {
      const wabas = await listOwnedWabas(business.businessId, accessToken).catch(() => []);
      for (const waba of wabas) {
        // Not fatal to the connect flow — same posture as Meta Ads'
        // subscribePageToWebhook() — but this was previously never
        // called at all, so no connected WABA has ever actually
        // received real webhook events (inbound messages, delivery
        // status) from Meta, only fabricated test payloads.
        let webhookSubscribed = false;
        try {
          await subscribeWabaToApp(waba.wabaId, accessToken);
          webhookSubscribed = true;
        } catch (err) {
          console.error(`[whatsapp] failed to subscribe WABA ${waba.wabaId} to webhook:`, err.message);
        }

        const { rows: accountRows } = await query(
          `INSERT INTO whatsapp_accounts (user_id, waba_id, business_name, status, connected_at, webhook_subscribed)
           VALUES ($1, $2, $3, 'active', now(), $4)
           ON CONFLICT (waba_id) DO UPDATE SET business_name = EXCLUDED.business_name, status = 'active', connected_at = now(), webhook_subscribed = EXCLUDED.webhook_subscribed
           RETURNING id`,
          [userId, waba.wabaId, waba.name || business.name, webhookSubscribed]
        );
        const whatsappAccountId = accountRows[0].id;
        connectedWabas += 1;

        await query(`INSERT INTO whatsapp_tokens (whatsapp_account_id, encrypted_token) VALUES ($1, $2)`, [
          whatsappAccountId,
          encrypt(accessToken),
        ]);

        const numbers = await listPhoneNumbers(waba.wabaId, accessToken).catch(() => []);
        for (const number of numbers) {
          const makeDefault = !hasDefaultPhoneNumber;
          if (makeDefault) hasDefaultPhoneNumber = true;
          await query(
            `INSERT INTO whatsapp_phone_numbers (whatsapp_account_id, phone_number_id, display_phone_number, verified_name, quality_rating, code_verification_status, is_default, connected_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7, now())
             ON CONFLICT (phone_number_id) DO UPDATE SET display_phone_number = EXCLUDED.display_phone_number, verified_name = EXCLUDED.verified_name, quality_rating = EXCLUDED.quality_rating, code_verification_status = EXCLUDED.code_verification_status`,
            [
              whatsappAccountId,
              number.phoneNumberId,
              number.displayPhoneNumber,
              number.verifiedName,
              number.qualityRating,
              number.codeVerificationStatus,
              makeDefault,
            ]
          );
          connectedNumbers += 1;
        }
      }
    }
  } catch (err) {
    console.error('[whatsapp] OAuth connect failed:', err);
    return res.redirect(`${env.clientUrl}/crm?tab=whatsapp&error=${encodeURIComponent(err.message)}`);
  }

  res.redirect(`${env.clientUrl}/crm?tab=whatsapp&connected=1&wabas=${connectedWabas}&numbers=${connectedNumbers}`);
});

export const listAccounts = asyncHandler(async (req, res) => {
  const [accounts, numbers] = await Promise.all([
    query(`SELECT * FROM whatsapp_accounts ORDER BY connected_at DESC`),
    query(`SELECT * FROM whatsapp_phone_numbers ORDER BY connected_at DESC`),
  ]);
  res.json({ accounts: accounts.rows, phoneNumbers: numbers.rows });
});

export const disconnectAccount = asyncHandler(async (req, res) => {
  const { rows } = await query(`UPDATE whatsapp_accounts SET status = 'revoked' WHERE id = $1 RETURNING *`, [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'WhatsApp account not found');
  // Previously left this account's phone numbers is_default=true forever,
  // silently breaking every send once getDefaultPhoneNumberWithToken()'s
  // active-account JOIN stopped matching them, with no UI/API path to
  // recover — self-heals by promoting another active number instead.
  await clearDefaultForAccount(req.params.id);
  res.json({ account: rows[0] });
});

export const setDefaultNumber = asyncHandler(async (req, res) => {
  const updated = await setDefaultPhoneNumber(req.params.id);
  if (!updated) throw new ApiError(404, 'Phone number not found, or its account is not active.');
  res.json({ phoneNumber: updated });
});
