import { query } from '../config/db.js';
import { verifyWebhookSignature } from '../services/razorpayPayments.service.js';
import { markInvoicePaidRecord } from './invoices.controller.js';
import { getOrCreateChatForClient, sendMessage } from '../services/whatsappWeb.service.js';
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
  try {
    const { chat, account } = await getOrCreateChatForClient(clientId);
    await sendMessage({ accountId: account.id, chatId: chat.id, body, senderType: 'ai' });
  } catch (err) {
    console.error('[razorpay webhook] failed to notify client over WhatsApp:', err.message);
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
    }
    await query('UPDATE razorpay_webhook_events SET processed = true, processed_at = now() WHERE id = $1', [eventId]);
  } catch (err) {
    console.error('[razorpay webhook] processing failed:', err);
    await query('UPDATE razorpay_webhook_events SET error = $2, processed_at = now() WHERE id = $1', [eventId, err.message]);
  }
});
