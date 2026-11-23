import { query } from '../config/db.js';
import { verifyWebhookSignature } from '../services/razorpayPayments.service.js';
import { markInvoicePaidRecord } from './invoices.controller.js';
import { getOrCreateChatForClient, sendMessage, sendMessageByPhone, getAutomationDefaultAccount, retryWhatsAppSend } from '../services/whatsappWeb.service.js';
import { recordSubscriptionCharge } from '../services/revenue.service.js';
import { notifyUser } from '../services/notification.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

async function notifyAdmins(title, body, link) {
  const { rows } = await query(`SELECT id FROM users WHERE role IN ('super_admin', 'owner', 'admin') AND is_active = true`);
  await Promise.all(rows.map((u) => notifyUser(u.id, { title, body, link })));
}

// Shared by the failed-payment handler below — best-effort, never throws
// past its own boundary, matching markInvoicePaidRecord's own stance
// that a WhatsApp delivery failure must never break webhook processing.
async function notifyClientOverWhatsApp(clientId, body) {
  if (!clientId) return;
  const doSend = async () => {
    const { chat, account } = await getOrCreateChatForClient(clientId);
    await sendMessage({ accountId: account.id, chatId: chat.id, body, senderType: 'ai' });
  };
  try {
    await doSend();
  } catch (err) {
    console.error('[razorpay webhook] client notification send failed, retrying in background for up to 2 minutes:', err.message);
    retryWhatsAppSend(doSend, { label: `client notification to ${clientId}` });
  }
}

// Organizations aren't CRM clients (no existing chat to reuse), so this
// goes through sendMessageByPhone instead — same best-effort,
// never-throws-past-its-boundary stance as notifyClientOverWhatsApp above.
async function notifyOrgOverWhatsApp(phone, body) {
  if (!phone) return;
  const doSend = async () => {
    const account = await getAutomationDefaultAccount();
    await sendMessageByPhone({ accountId: account.id, phone, body, senderType: 'ai' });
  };
  try {
    await doSend();
  } catch (err) {
    console.error('[razorpay webhook] organization receipt send failed, retrying in background for up to 2 minutes:', err.message);
    retryWhatsAppSend(doSend, { label: `subscription receipt to ${phone}` });
  }
}

// Same shape as metaWebhook.controller.js#receiveWebhook — ack fast
// (payment gateways retry aggressively on anything but a quick 2xx),
// durably log the event before processing so a crash mid-handling never
// silently drops a real payment confirmation, and only act on it once
// the signature is verified.
export const receiveRazorpayWebhook = asyncHandler(async (req, res) => {
  const signatureValid = verifyWebhookSignature(req);
  const body = req.body || {};
  const eventType = body.event || 'unknown';

  const { rows: eventRows } = await query(
    `INSERT INTO razorpay_webhook_events (event_type, payload, signature_valid) VALUES ($1, $2, $3) RETURNING id`,
    [eventType, JSON.stringify(body), signatureValid]
  );
  const eventId = eventRows[0].id;

  res.sendStatus(200);

  if (!signatureValid) {
    await query('UPDATE razorpay_webhook_events SET error = $2 WHERE id = $1', [eventId, 'Invalid signature — not processed.']);
    return;
  }

  try {
    // Razorpay's real, documented Payment Link webhook shape: the event
    // payload nests the payment link and payment as separate entities
    // under payload.payment_link.entity / payload.payment.entity — not
    // top-level fields the way some other gateways flatten them.
    if (eventType === 'payment_link.paid') {
      const paymentLinkId = body.payload?.payment_link?.entity?.id;
      const gatewayPaymentId = body.payload?.payment?.entity?.id;
      if (!paymentLinkId) throw new Error('Webhook payload has no payment_link entity id to match against an invoice.');

      const { rows } = await query(`SELECT * FROM invoices WHERE payment_link_id = $1`, [paymentLinkId]);
      const invoice = rows[0];
      if (!invoice) throw new Error(`No invoice found for payment_link_id ${paymentLinkId}.`);

      if (invoice.status !== 'paid') {
        // markInvoicePaidRecord (invoices.controller.js) now also handles
        // project auto-creation itself — shared with the manual "mark
        // paid" path (the direct UPI QR flow has no webhook of its own).
        await markInvoicePaidRecord(invoice.id, { gateway: 'razorpay', gatewayPaymentId });
      }
      // Already paid — a duplicate webhook delivery for the same event,
      // safe to no-op (the gateway_payment_id unique index would also
      // reject a genuine double-insert if this check were ever bypassed).
    } else if (eventType === 'payment.failed') {
      // A failed attempt on a Payment Link does NOT expire the link —
      // Razorpay lets the customer retry the same link, so this only
      // notifies (lead + admin), it never touches invoice.status. Falls
      // back to payment.entity.notes.invoice_id (set when the link was
      // created, see razorpayPayments.service.js) if the payment_link
      // entity itself isn't present on this event — a failed attempt's
      // payload shape is less consistently documented than a paid one.
      const paymentLinkId = body.payload?.payment_link?.entity?.id;
      const paymentEntity = body.payload?.payment?.entity;
      const invoiceIdFromNotes = paymentEntity?.notes?.invoice_id;
      const errorDescription = paymentEntity?.error_description || 'the payment did not go through';

      let invoice = null;
      if (paymentLinkId) {
        ({ rows: [invoice] } = await query(`SELECT * FROM invoices WHERE payment_link_id = $1`, [paymentLinkId]));
      } else if (invoiceIdFromNotes) {
        ({ rows: [invoice] } = await query(`SELECT * FROM invoices WHERE id = $1`, [invoiceIdFromNotes]));
      }

      if (invoice && invoice.status !== 'paid') {
        const { rows: clientRows } = await query('SELECT name FROM clients WHERE id = $1', [invoice.client_id]);
        const clientName = clientRows[0]?.name || null;

        await notifyClientOverWhatsApp(
          invoice.client_id,
          `Your payment attempt for invoice ${invoice.invoice_number} (₹${Number(invoice.total_amount).toLocaleString('en-IN')}) didn't go through — ${errorDescription}. No worries, you can try again using the same payment link, or let us know if you'd like help with a different payment method.`
        );

        await notifyAdmins(
          'Payment attempt failed',
          `${clientName || 'A client'}'s payment attempt for invoice ${invoice.invoice_number} (₹${Number(invoice.total_amount).toLocaleString('en-IN')}) failed — ${errorDescription}.`,
          `/documents?tab=invoices`
        );
      }
    } else if (eventType.startsWith('subscription.')) {
      // Real, documented Razorpay Subscriptions webhook shape:
      // payload.subscription.entity.id/status. This is the ONLY place
      // organizations.subscription_status is ever authoritatively set to
      // 'active' — subscriptions.service.js#createSubscriptionCheckout
      // deliberately never flips it itself, so an org can't unlock a
      // paid plan's features just by a checkout link existing, only by
      // Razorpay actually confirming the payment/mandate went through.
      const subscriptionId = body.payload?.subscription?.entity?.id;
      if (!subscriptionId) throw new Error('Webhook payload has no subscription entity id to match against an organization.');

      const { rows: orgRows } = await query('SELECT * FROM organizations WHERE razorpay_subscription_id = $1', [subscriptionId]);
      const org = orgRows[0];
      if (!org) throw new Error(`No organization found for razorpay_subscription_id ${subscriptionId}.`);

      const STATUS_MAP = {
        'subscription.activated': 'active',
        'subscription.charged': 'active',
        'subscription.completed': 'active',
        'subscription.pending': 'past_due',
        'subscription.halted': 'past_due',
        'subscription.cancelled': 'cancelled',
        'subscription.paused': 'cancelled',
        'subscription.expired': 'cancelled',
      };
      // Recorded on every real charge, not gated by the status-change
      // check below — that check only fires once (the first time status
      // actually changes), but subscription.charged fires on EVERY
      // renewal cycle, most of which don't change status at all (it's
      // already 'active'). Revenue would silently stop being tracked
      // after the very first billing cycle without this being separate.
      if (eventType === 'subscription.charged') {
        const amountPaise = body.payload?.payment?.entity?.amount;
        const paymentId = body.payload?.payment?.entity?.id;
        if (amountPaise != null) {
          await recordSubscriptionCharge({
            organizationId: org.id,
            planId: org.plan_id,
            amountRupees: amountPaise / 100,
            razorpayPaymentId: paymentId,
          }).catch((err) => console.error('[razorpay webhook] failed to record platform revenue:', err.message));
        }
      }

      const newStatus = STATUS_MAP[eventType];
      if (newStatus && newStatus !== org.subscription_status) {
        await query(`UPDATE organizations SET subscription_status = $2 WHERE id = $1`, [org.id, newStatus]);
        await notifyAdmins(
          `Organization subscription ${newStatus}`,
          `${org.name}'s subscription is now "${newStatus}" (${eventType}).`,
          `/organizations/${org.id}`
        );

        if (newStatus === 'active') {
          const { rows: planRows } = await query('SELECT name, price, billing_interval FROM plans WHERE id = $1', [org.plan_id]);
          const plan = planRows[0];
          await notifyOrgOverWhatsApp(
            org.billing_whatsapp_phone,
            `Payment received! Your subscription for ${org.name}${plan ? ` — ${plan.name} (₹${Number(plan.price).toLocaleString('en-IN')}/${plan.billing_interval})` : ''} is now active. Thank you! 🎉`
          );
        }
      }
    }
    await query('UPDATE razorpay_webhook_events SET processed = true, processed_at = now() WHERE id = $1', [eventId]);
  } catch (err) {
    console.error('[razorpay webhook] processing failed:', err);
    await query('UPDATE razorpay_webhook_events SET error = $2, processed_at = now() WHERE id = $1', [eventId, err.message]);
  }
});
