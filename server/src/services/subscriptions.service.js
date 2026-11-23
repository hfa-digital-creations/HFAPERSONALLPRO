import { query } from '../config/db.js';
import { ApiError } from '../utils/apiError.js';
import { getPlan } from './plans.service.js';
import { createRazorpayPlan, createRazorpayCustomer, createRazorpaySubscription, isRazorpayConfigured } from './razorpayPayments.service.js';
import { sendMessageByPhone, getAutomationDefaultAccount, retryWhatsAppSend } from './whatsappWeb.service.js';

const DEFAULT_TRIAL_DAYS = 14;

// "Give free trial" — a direct super admin action, independent of any
// voucher (vouchers.service.js#redeemVoucher can also grant trial days,
// this is the same mechanism triggered manually instead of by a code).
export async function startTrial(organizationId, { days, planId } = {}) {
  const trialDays = days && days > 0 ? days : DEFAULT_TRIAL_DAYS;
  const trialEndsAt = new Date();
  trialEndsAt.setDate(trialEndsAt.getDate() + trialDays);

  const sets = [`subscription_status = 'trialing'`, `trial_ends_at = $2`];
  const values = [organizationId, trialEndsAt];
  if (planId) {
    values.push(planId);
    sets.push(`plan_id = $${values.length}`);
  }

  const { rows } = await query(
    `UPDATE organizations SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
    values
  );
  if (!rows[0]) throw new ApiError(404, 'Organization not found');
  return rows[0];
}

// "Plan custom manually by super admin" — assigns a plan and marks the
// org active with no real payment involved (a comped/manual override).
// Distinct from createSubscriptionCheckout below, which is the real
// pay-through-Razorpay path.
export async function assignPlanManually(organizationId, planId) {
  const plan = await getPlan(planId); // throws 404 if the plan doesn't exist

  // A plan with chatbot_credits_included set switches the org to metered
  // usage at exactly that grant — a plan with it left null (unlimited/
  // not a chatbot-tiered plan) leaves the org's existing credit mode
  // untouched rather than silently resetting it.
  const creditsClause = plan.chatbot_credits_included != null ? `, chatbot_credits_unlimited = false, chatbot_credits_remaining = $3` : '';
  const values = [organizationId, planId];
  if (plan.chatbot_credits_included != null) values.push(plan.chatbot_credits_included);

  const { rows } = await query(
    `UPDATE organizations SET plan_id = $2, subscription_status = 'active', trial_ends_at = NULL${creditsClause} WHERE id = $1 RETURNING *`,
    values
  );
  if (!rows[0]) throw new ApiError(404, 'Organization not found');
  return rows[0];
}

// The real billing path: lazily creates this plan on Razorpay (cached on
// plans.razorpay_plan_id — created once, reused for every org billed on
// it), creates/reuses a Razorpay Customer for the organization, and
// starts a Subscription. Returns a checkout short_url the organization's
// admin completes payment authorization at — same "share this link"
// pattern as the existing Payment Links flow. subscription_status is
// deliberately left untouched here; only the webhook (subscription
// .activated/.charged) is authoritative for flipping it to 'active',
// so a checkout link that's never completed can't silently unlock a
// paid plan's features.
export async function createSubscriptionCheckout(organizationId, planId, { phone } = {}) {
  if (!isRazorpayConfigured()) throw new ApiError(503, 'Razorpay is not configured.');

  const plan = await getPlan(planId);
  const { rows: orgRows } = await query('SELECT * FROM organizations WHERE id = $1', [organizationId]);
  const org = orgRows[0];
  if (!org) throw new ApiError(404, 'Organization not found');

  let razorpayPlanId = plan.razorpay_plan_id;
  if (!razorpayPlanId) {
    const created = await createRazorpayPlan({ name: plan.name, amountRupees: plan.price, interval: plan.billing_interval });
    razorpayPlanId = created.razorpayPlanId;
    await query('UPDATE plans SET razorpay_plan_id = $2 WHERE id = $1', [planId, razorpayPlanId]);
  }

  let razorpayCustomerId = org.razorpay_customer_id;
  if (!razorpayCustomerId) {
    const { rows: adminRows } = await query(
      `SELECT email FROM users WHERE organization_id = $1 AND role = 'admin' AND is_active = true ORDER BY created_at ASC LIMIT 1`,
      [organizationId]
    );
    const customer = await createRazorpayCustomer({ name: org.name, email: adminRows[0]?.email });
    razorpayCustomerId = customer.razorpayCustomerId;
  }

  const totalCount = plan.billing_interval === 'yearly' ? 10 : 120; // ~10 years of billing cycles either way
  const subscription = await createRazorpaySubscription({
    razorpayPlanId,
    totalCount,
    notes: { organization_id: organizationId, organization_name: org.name, plan_id: planId },
  });

  // Persisted (not just used for the one-off send below) so the webhook
  // handler can send a payment-success receipt to the same number once
  // Razorpay actually confirms the charge — that confirmation can arrive
  // minutes or hours after this request returns.
  const { rows } = await query(
    `UPDATE organizations
     SET plan_id = $2, razorpay_customer_id = $3, razorpay_subscription_id = $4, subscription_checkout_url = $5,
         billing_whatsapp_phone = COALESCE($6, billing_whatsapp_phone)
     WHERE id = $1 RETURNING *`,
    [organizationId, planId, razorpayCustomerId, subscription.razorpaySubscriptionId, subscription.checkoutUrl, phone || null]
  );

  // A WhatsApp send failure must never undo an already-created Razorpay
  // subscription; the checkout link is still returned to the super admin
  // either way to share manually. On failure, retries in the background
  // for up to 2 minutes (retryWhatsAppSend) rather than giving up after
  // one attempt or blocking this response while it retries.
  let whatsapp = { sent: false };
  if (phone) {
    const messageBody = `Hi! Here's the subscription checkout link for ${org.name} — ${plan.name} (₹${Number(plan.price).toLocaleString('en-IN')}/${plan.billing_interval}):\n${subscription.checkoutUrl}\n\nComplete payment authorization here to activate your plan.`;
    const doSend = async () => {
      const account = await getAutomationDefaultAccount();
      await sendMessageByPhone({ accountId: account.id, phone, body: messageBody, senderType: 'ai' });
    };
    try {
      await doSend();
      whatsapp = { sent: true };
    } catch (err) {
      console.error('[subscriptions] checkout link send failed, retrying in background for up to 2 minutes:', err.message);
      whatsapp = { sent: false, retrying: true, error: err.message };
      retryWhatsAppSend(doSend, { label: `subscription checkout link to ${phone}` });
    }
  }

  return { organization: rows[0], whatsapp };
}

// Trial-expiry scheduler job (scheduler/jobs/expireTrials.job.js) calls
// this — any org whose trial has lapsed and never converted to a real
// paid subscription drops to 'cancelled', which featureAccess.service.js
// treats the same as "no plan" (every plan-gated feature locks).
export async function expireLapsedTrials() {
  const { rows } = await query(
    `UPDATE organizations
     SET subscription_status = 'cancelled'
     WHERE subscription_status = 'trialing' AND trial_ends_at < now()
     RETURNING id, name`
  );
  return rows;
}
