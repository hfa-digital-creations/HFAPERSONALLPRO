import crypto from 'node:crypto';
import { env } from '../config/env.js';

// No Razorpay merchant/API account exists for this business yet —
// creating one requires real email/phone verification and business
// identity that isn't this app's to provide (see the explicit "shouldn't
// be faked" stance already in this project's own roadmap for live
// payment gateway work). Every function here is written as a real
// integration against Razorpay's documented REST conventions, ready to
// work the moment real credentials are set in env — but
// isRazorpayConfigured() is the one gate every caller must check first,
// and nothing in this file ever invents a fallback/mock payment link. A
// fake link sent to a real lead over WhatsApp would be actively harmful
// (a broken or misleading link in a real business conversation), not a
// harmless stub — so "not configured" must always surface as an honest
// failure the caller handles (notify a human), never as fabricated
// success.
export function isRazorpayConfigured() {
  return Boolean(env.razorpay.keyId && env.razorpay.keySecret);
}

export class RazorpayNotConfiguredError extends Error {
  constructor() {
    super('Razorpay is not configured — set RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET.');
    this.name = 'RazorpayNotConfiguredError';
  }
}

const API_BASE = 'https://api.razorpay.com/v1';

// Razorpay auth is a static key_id/key_secret pair used as HTTP Basic
// Auth on every request — unlike Zoho's OAuth refresh-token grant, there
// is no token to fetch/cache/refresh here at all.
function authHeader() {
  const token = Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString('base64');
  return `Basic ${token}`;
}

/**
 * Creates a real Razorpay Payment Link for an invoice. Throws
 * RazorpayNotConfiguredError if credentials aren't set — callers (the
 * WhatsApp confirm-quotation tool) must catch that specifically and
 * notify a human rather than proceeding, never invent a link of their
 * own. Razorpay's API takes amount in paise (the smallest INR unit),
 * not rupees — this app stores totals in rupees everywhere else, so the
 * *100 conversion happens here, at the one boundary that needs it,
 * rather than leaking a paise-vs-rupee distinction into callers.
 */
export async function createPaymentLink({ invoice, clientName, clientPhone, description }) {
  if (!isRazorpayConfigured()) throw new RazorpayNotConfiguredError();

  const res = await fetch(`${API_BASE}/payment_links`, {
    method: 'POST',
    headers: {
      Authorization: authHeader(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(Number(invoice.total_amount) * 100),
      currency: 'INR',
      accept_partial: false,
      description: description || `Invoice ${invoice.invoice_number} — HFA Digital Creations`,
      customer: {
        name: clientName || undefined,
        contact: clientPhone || undefined,
      },
      notify: { sms: Boolean(clientPhone), email: false },
      reminder_enable: true,
      notes: { invoice_id: invoice.id, invoice_number: invoice.invoice_number },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(`Razorpay payment link creation failed: ${data.error?.description || res.status}`);
  }

  return {
    paymentLinkId: data.id,
    url: data.short_url,
  };
}

/**
 * Real Razorpay Subscriptions API — separate from the Payment Links
 * flow above (one-off invoices) — used for recurring per-organization
 * billing (subscriptions.service.js). Three real, documented calls:
 * a Plan (the billing template: amount + interval), a Customer (the
 * organization being billed), and a Subscription (binds a customer to a
 * plan and produces a checkout short_url the org completes payment
 * authorization at — Razorpay's classic Subscriptions API doesn't take
 * a customer_id directly on subscription creation; the payer's details
 * are collected at that checkout page, same UX shape as a Payment Link).
 */
export async function createRazorpayPlan({ name, amountRupees, interval }) {
  if (!isRazorpayConfigured()) throw new RazorpayNotConfiguredError();

  const res = await fetch(`${API_BASE}/plans`, {
    method: 'POST',
    headers: { Authorization: authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      period: interval === 'yearly' ? 'yearly' : 'monthly',
      interval: 1,
      item: {
        name,
        amount: Math.round(Number(amountRupees) * 100),
        currency: 'INR',
        description: `HFA OS — ${name}`,
      },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(`Razorpay plan creation failed: ${data.error?.description || res.status}`);
  }
  return { razorpayPlanId: data.id };
}

// fail_existing: '0' makes Razorpay return the existing customer instead
// of erroring when one already exists with the same email/contact —
// documented Razorpay behavior, avoids this app having to maintain its
// own "did we already create this customer" lookup.
export async function createRazorpayCustomer({ name, email, phone }) {
  if (!isRazorpayConfigured()) throw new RazorpayNotConfiguredError();

  const res = await fetch(`${API_BASE}/customers`, {
    method: 'POST',
    headers: { Authorization: authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      email: email || undefined,
      contact: phone || undefined,
      fail_existing: '0',
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(`Razorpay customer creation failed: ${data.error?.description || res.status}`);
  }
  return { razorpayCustomerId: data.id };
}

export async function createRazorpaySubscription({ razorpayPlanId, totalCount, notes }) {
  if (!isRazorpayConfigured()) throw new RazorpayNotConfiguredError();

  const res = await fetch(`${API_BASE}/subscriptions`, {
    method: 'POST',
    headers: { Authorization: authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      plan_id: razorpayPlanId,
      total_count: totalCount || 120, // ~10 years of monthly cycles — Razorpay requires a finite count, not "forever"
      customer_notify: 1,
      notes: notes || {},
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    throw new Error(`Razorpay subscription creation failed: ${data.error?.description || res.status}`);
  }
  return { razorpaySubscriptionId: data.id, checkoutUrl: data.short_url };
}

/**
 * Razorpay webhook signature verification, per Razorpay's own documented
 * convention: HMAC-SHA256 over the raw request body using the webhook
 * secret (the same string entered when registering the webhook in the
 * Dashboard), hex-encoded, sent in the X-Razorpay-Signature header.
 * Unlike the Zoho version this replaced, this scheme is Razorpay's real,
 * stable, documented API — not an assumption pending confirmation.
 */
export function verifyWebhookSignature(req) {
  const signature = req.headers['x-razorpay-signature'];
  if (!signature || !env.razorpay.webhookSecret || !req.rawBody) return false;
  const expected = crypto.createHmac('sha256', env.razorpay.webhookSecret).update(req.rawBody).digest('hex');
  const a = Buffer.from(String(signature));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
