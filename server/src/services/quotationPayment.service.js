import { query } from '../config/db.js';
import { convertProposalToInvoiceRecord } from '../controllers/proposals.controller.js';
import { generateInvoiceFiles } from './documents.service.js';
import { createPaymentLink, isRazorpayConfigured, RazorpayNotConfiguredError } from './razorpayPayments.service.js';
import { sendMessage, retryWhatsAppSend } from './whatsappWeb.service.js';
import { notifyUser } from './notification.service.js';

async function getLatestAiProposal(clientId) {
  const { rows } = await query(
    `SELECT * FROM proposals WHERE client_id = $1 AND source = 'whatsapp_ai' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [clientId]
  );
  return rows[0] || null;
}

async function notifyAdmins(title, body, link) {
  const { rows } = await query(`SELECT id FROM users WHERE role IN ('super_admin', 'owner', 'admin') AND is_active = true`);
  await Promise.all(rows.map((u) => notifyUser(u.id, { title, body, link })));
}

/**
 * Called when the lead explicitly confirms their WhatsApp-AI-generated
 * quotation. Converts it to an invoice (idempotent — reuses an existing
 * invoice for this proposal rather than creating a second one on a
 * repeated "yes"), carries over any already-applied negotiation discount
 * (quotationNegotiation.service.js) so the invoice charges exactly what
 * the client already agreed to — not the pre-discount price — then
 * requests a real Razorpay payment link and sends it over WhatsApp.
 * Never sends anything if Razorpay isn't configured; notifies an admin
 * instead so the lead's "yes" doesn't just vanish (the same standard
 * this WhatsApp AI's own system prompt already holds itself to
 * elsewhere).
 *
 * Deliberately Razorpay-only — a direct-to-VPA UPI QR path was built and
 * tested here too, but explicitly dropped in favor of staying entirely
 * within Razorpay's webhook-confirmed, auto-paid, auto-project flow
 * rather than splitting into a second channel with no automatic
 * confirmation at all.
 */
export async function confirmQuotationAndRequestPayment(clientId, chatId) {
  const proposal = await getLatestAiProposal(clientId);
  if (!proposal) return { status: 'no_quotation' };

  const { rows: clientRows } = await query('SELECT name, phone FROM clients WHERE id = $1', [clientId]);
  const client = clientRows[0];

  let invoice;
  const { rows: existingInvoiceRows } = await query(
    `SELECT * FROM invoices WHERE proposal_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [proposal.id]
  );
  if (existingInvoiceRows[0]) {
    invoice = existingInvoiceRows[0];
  } else {
    ({ invoice } = await convertProposalToInvoiceRecord(proposal.id, proposal.created_by || null));

    // Carry over any negotiation discount already applied to the
    // proposal — createInvoiceRecord (called inside
    // convertProposalToInvoiceRecord) recomputes totals fresh from
    // proposal.items/taxRate with no knowledge of proposal.discount_percent,
    // so without this the invoice would silently charge the pre-discount
    // price even though the client already saw and agreed to a lower one.
    if (Number(proposal.discount_percent) > 0) {
      const rawSubtotal = Number(invoice.subtotal);
      const discountedSubtotal = Math.round(rawSubtotal * (1 - Number(proposal.discount_percent) / 100) * 100) / 100;
      const taxAmount = Math.round(discountedSubtotal * (Number(invoice.tax_rate) / 100) * 100) / 100;
      const total = Math.round((discountedSubtotal + taxAmount) * 100) / 100;

      const { rows } = await query(
        `UPDATE invoices SET subtotal = $2, tax_amount = $3, total_amount = $4, updated_at = now() WHERE id = $1 RETURNING *`,
        [invoice.id, discountedSubtotal, taxAmount, total]
      );
      invoice = rows[0];
      await query(`UPDATE payments SET amount = $2 WHERE invoice_id = $1`, [invoice.id, total]);

      const { pdfPath } = await generateInvoiceFiles(invoice, client?.name);
      const updated = await query(`UPDATE invoices SET pdf_path = $2, updated_at = now() WHERE id = $1 RETURNING *`, [
        invoice.id,
        pdfPath,
      ]);
      invoice = updated.rows[0];
    }
  }

  // A link already exists — actually resend it rather than telling the
  // lead to scroll up and find it themselves (a real frustration point:
  // a lead who asks again just wants the link handed to them again, not
  // homework). Same best-effort retry pattern as the first-send path
  // below; a resend failure still reports 'already_sent' so the AI never
  // claims one went out when it didn't.
  if (invoice.payment_link_url) {
    if (chatId) {
      const accountId = (await query('SELECT whatsapp_web_account_id FROM whatsapp_web_chats WHERE id = $1', [chatId])).rows[0]
        ?.whatsapp_web_account_id;
      const messageBody = `Here's your payment link again for invoice ${invoice.invoice_number} (₹${Number(invoice.total_amount).toLocaleString('en-IN')}):\n${invoice.payment_link_url}`;
      const doSend = () => sendMessage({ accountId, chatId, body: messageBody, senderType: 'ai' });
      try {
        await doSend();
      } catch (err) {
        console.error('[quotation-payment] payment link resend failed, retrying in background for up to 2 minutes:', err.message);
        retryWhatsAppSend(doSend, { label: `payment link resend to chat ${chatId}` });
      }
    }
    return { status: 'already_sent', url: invoice.payment_link_url, total: Number(invoice.total_amount) };
  }

  if (!isRazorpayConfigured()) {
    await notifyAdmins(
      'Lead confirmed a quotation — payment collection needs you',
      `${client?.name || 'A lead'} confirmed their quotation (invoice ${invoice.invoice_number}, ₹${Number(invoice.total_amount).toLocaleString('en-IN')}) but Razorpay isn't connected yet. Share payment details with them directly.`,
      `/documents?tab=invoices`
    );
    return { status: 'not_configured', total: Number(invoice.total_amount), invoiceNumber: invoice.invoice_number };
  }

  let link;
  try {
    link = await createPaymentLink({
      invoice,
      clientName: client?.name,
      clientPhone: client?.phone,
    });
  } catch (err) {
    if (!(err instanceof RazorpayNotConfiguredError)) console.error('[quotation-payment] Razorpay payment link failed:', err.message);
    await notifyAdmins(
      'Lead confirmed a quotation — payment link failed',
      `${client?.name || 'A lead'} confirmed invoice ${invoice.invoice_number} but creating the Razorpay payment link failed: ${err.message}. Share payment details with them directly.`,
      `/documents?tab=invoices`
    );
    return { status: 'link_failed', total: Number(invoice.total_amount), invoiceNumber: invoice.invoice_number };
  }

  await query(
    `UPDATE invoices SET payment_link_url = $2, payment_link_id = $3, payment_gateway = 'razorpay', payment_link_sent_at = now(), updated_at = now() WHERE id = $1`,
    [invoice.id, link.url, link.paymentLinkId]
  );

  if (chatId) {
    const accountId = (await query('SELECT whatsapp_web_account_id FROM whatsapp_web_chats WHERE id = $1', [chatId])).rows[0]
      ?.whatsapp_web_account_id;
    const messageBody = `You're all set! Here's your secure payment link for invoice ${invoice.invoice_number} (₹${Number(invoice.total_amount).toLocaleString('en-IN')}):\n${link.url}\n\nOnce paid, we'll get started right away. 🎉`;
    const doSend = () => sendMessage({ accountId, chatId, body: messageBody, senderType: 'ai' });
    try {
      await doSend();
    } catch (err) {
      console.error('[quotation-payment] payment link send failed, retrying in background for up to 2 minutes:', err.message);
      retryWhatsAppSend(doSend, { label: `quotation payment link to chat ${chatId}` });
    }
  }

  return { status: 'sent', url: link.url, total: Number(invoice.total_amount), invoiceNumber: invoice.invoice_number };
}
