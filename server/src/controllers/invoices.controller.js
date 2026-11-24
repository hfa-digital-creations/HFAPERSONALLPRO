import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { generateInvoiceFiles, generateReceiptFiles, computeTotals } from '../services/documents.service.js';
import { indexDocument } from '../services/knowledge.service.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import { fireAutomationEvent } from '../services/automationEvents.service.js';
import { createProjectFromPaidInvoice } from '../services/projectAutoCreate.service.js';
import { getOrCreateChatForClient, sendMessage, sendMediaMessage, retryWhatsAppSend } from '../services/whatsappWeb.service.js';
import { notifyUser } from '../services/notification.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';
import { assertResourceOrgAccess, orgScopeSql, resolveOrgIdFromClient } from '../services/permissions.service.js';

const itemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
});

const invoiceSchema = z.object({
  clientId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid().optional().nullable(),
  proposalId: z.string().uuid().optional().nullable(),
  items: z.array(itemSchema).min(1),
  taxRate: z.number().min(0).max(100).optional().default(0),
  dueDate: z.string().optional().nullable(),
});

export const listInvoices = asyncHandler(async (req, res) => {
  const scope = orgScopeSql(req, 1, 'i.organization_id');
  const { rows } = await query(
    `SELECT i.*, c.name AS client_name
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.deleted_at IS NULL ${scope.clause}
     ORDER BY i.created_at DESC`,
    scope.params
  );
  res.json({ invoices: rows });
});

async function nextInvoiceNumber(client) {
  const year = new Date().getFullYear();
  const { rows } = await client.query(
    `SELECT COUNT(*)::int AS count FROM invoices WHERE invoice_number LIKE $1`,
    [`INV-${year}-%`]
  );
  const serial = String(rows[0].count + 1).padStart(4, '0');
  return `INV-${year}-${serial}`;
}

/**
 * Shared by the direct "create invoice" endpoint and proposal-to-invoice
 * conversion — both need the same numbering/PDF/payment-record/indexing
 * steps, just sourced from different inputs (a form body vs. an existing
 * proposal's fields).
 */
export async function createInvoiceRecord({ clientId, projectId, proposalId, items, taxRate, dueDate, createdBy }) {
  const { subtotal, taxAmount, total } = computeTotals(items, taxRate);

  let clientName = null;
  if (clientId) {
    const { rows } = await query('SELECT name FROM clients WHERE id = $1', [clientId]);
    clientName = rows[0]?.name ?? null;
  }
  // Derived from the client, not a request — this is called from
  // several non-HTTP entry points (WhatsApp AI quotations, proposal
  // conversion, Razorpay webhooks) with no req.user to derive it from.
  const organizationId = await resolveOrgIdFromClient(clientId);

  let invoice = await withTransaction(async (client) => {
    const invoiceNumber = await nextInvoiceNumber(client);
    const { rows } = await client.query(
      `INSERT INTO invoices (client_id, project_id, proposal_id, invoice_number, items, subtotal, tax_rate, tax_amount, total_amount, due_date, created_by, organization_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        clientId || null,
        projectId || null,
        proposalId || null,
        invoiceNumber,
        JSON.stringify(items),
        subtotal,
        taxRate,
        taxAmount,
        total,
        dueDate || null,
        createdBy,
        organizationId,
      ]
    );
    return rows[0];
  });

  const { pdfPath } = await generateInvoiceFiles(invoice, clientName);

  const updated = await query(
    `UPDATE invoices SET pdf_path = $2, updated_at = now() WHERE id = $1 RETURNING *`,
    [invoice.id, pdfPath]
  );
  invoice = updated.rows[0];

  await query(
    `INSERT INTO payments (client_id, project_id, invoice_id, amount, status, due_date)
     VALUES ($1, $2, $3, $4, 'pending', $5)`,
    [clientId || null, projectId || null, invoice.id, total, dueDate || null]
  );

  indexDocument({
    title: `Invoice ${invoice.invoice_number}${clientName ? ` for ${clientName}` : ''}`,
    kind: 'invoice',
    invoiceId: invoice.id,
    clientId: clientId,
    filePath: pdfPath,
    mimeType: 'application/pdf',
    createdBy,
    organizationId: invoice.organization_id,
    content: `Invoice ${invoice.invoice_number} for ${clientName || 'unspecified client'}. Total: ${total}.`,
  }).catch((err) => console.error('[knowledge] failed to index invoice:', err.message));

  fireAutomationEvent('invoice.created', {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoice_number,
    clientId: clientId || null,
    totalAmount: total,
  }).catch((err) => console.error('[automation-events] invoice.created failed:', err.message));

  return invoice;
}

export const createInvoice = asyncHandler(async (req, res) => {
  const body = invoiceSchema.parse(req.body);
  if (body.clientId) {
    const clientOrgId = await resolveOrgIdFromClient(body.clientId);
    assertResourceOrgAccess(req, clientOrgId);
  }
  const invoice = await createInvoiceRecord({ ...body, createdBy: req.user.id });
  res.status(201).json({ invoice });
});

/**
 * Shared by the manual status-change endpoint below and
 * razorpayWebhook.controller.js — both need the exact same
 * invoice+payments update and payment.received event, just triggered by
 * a human clicking a button vs. a real gateway webhook confirming money
 * actually moved. gateway/gatewayPaymentId are only set for the webhook
 * path (a manual "mark paid" has no gateway payment behind it).
 *
 * Project auto-creation lives here (not just in the webhook controller)
 * so a manually-marked payment — the direct UPI QR path, which has no
 * webhook by design (see quotationPayment.service.js) — still gets the
 * same "auto-create the project + starter sprint" behavior. Previously
 * this only fired on the webhook path, a real gap for any payment that
 * doesn't go through Razorpay's gateway.
 */
export async function markInvoicePaidRecord(invoiceId, { gateway, gatewayPaymentId } = {}) {
  const invoice = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE invoices SET status = 'paid', updated_at = now() WHERE id = $1 RETURNING *`,
      [invoiceId]
    );
    if (!rows[0]) throw new ApiError(404, 'Invoice not found');

    // $2 used twice in one statement (the SET and the CASE) — Postgres
    // tries to unify one inferred type across both usages and fails
    // ("text versus character varying") without an explicit cast on
    // both, the same class of bug already hit once in
    // aiLeadInsights.service.js. A pre-existing bug, not introduced by
    // this change — found live while verifying the new payment.received
    // automation event, since this endpoint had apparently never
    // actually been exercised this way before.
    await client.query(
      `UPDATE payments SET status = 'paid'::varchar, paid_at = now(), gateway = COALESCE($2, gateway), gateway_payment_id = COALESCE($3, gateway_payment_id)
       WHERE invoice_id = $1`,
      [invoiceId, gateway || null, gatewayPaymentId || null]
    );

    return rows[0];
  });

  fireAutomationEvent('payment.received', {
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoice_number,
    clientId: invoice.client_id,
    amount: invoice.total_amount,
  }).catch((err) => console.error('[automation-events] payment.received failed:', err.message));

  // A dedicated, unambiguous "payment received" notification — the
  // project-auto-creation one below is worded around the project, not
  // the payment, and skips entirely once a client already has a project
  // (a repeat invoice for an existing client would otherwise notify
  // nobody that money actually came in).
  const { rows: clientRows } = await query('SELECT name FROM clients WHERE id = $1', [invoice.client_id]);
  const clientName = clientRows[0]?.name || null;
  const { rows: adminRows } = await query(`SELECT id FROM users WHERE role IN ('super_admin', 'owner', 'admin') AND is_active = true`);
  await Promise.all(
    adminRows.map((u) =>
      notifyUser(u.id, {
        title: 'Payment received',
        body: `${clientName || 'A client'} paid invoice ${invoice.invoice_number} (₹${Number(invoice.total_amount).toLocaleString('en-IN')}).`,
        link: `/documents?tab=invoices`,
      })
    )
  ).catch((err) => console.error('[invoices] payment-received notification failed:', err.message));

  // Confirms to the CLIENT that their payment actually arrived — nothing
  // did this before; the lead would otherwise never hear back after
  // paying (no different for a Razorpay-webhook-confirmed payment or a
  // manually-marked one, like the direct UPI QR path). Best-effort: a
  // client with no WhatsApp-linkable phone, or the send itself failing,
  // never blocks the payment from actually being recorded as paid.
  const { isAutomationOn } = await import('../services/automationSwitches.service.js');
  if (invoice.client_id && (await isAutomationOn(invoice.organization_id, 'payment_confirmation'))) {
    const messageBody = `Payment received — thank you! 🎉 Invoice ${invoice.invoice_number} (₹${Number(invoice.total_amount).toLocaleString('en-IN')}) is marked paid, and we're getting started on your project right away. Your receipt is attached.`;

    // Renders a real PDF receipt (documents.service.js#generateReceiptFiles
    // — previously only reachable through a separate n8n-triggered email
    // flow, never wired into this, the actual moment a payment succeeds)
    // and sends it as the WhatsApp document attachment itself, with the
    // confirmation text as its caption — one message, not two. Falls back
    // to a text-only send if rendering the PDF fails, so a receipt-layout
    // bug never costs the client a payment confirmation altogether.
    const doSend = async () => {
      const { chat, account } = await getOrCreateChatForClient(invoice.client_id);
      let pdfPath;
      try {
        ({ pdfPath } = await generateReceiptFiles(invoice, clientName, {
          paymentMethod: gateway,
          transactionId: gatewayPaymentId,
        }));
      } catch (err) {
        console.error('[invoices] receipt PDF generation failed, sending text-only confirmation:', err.message);
      }

      if (pdfPath) {
        await sendMediaMessage({
          accountId: account.id,
          chatId: chat.id,
          objectKey: pdfPath,
          filename: `receipt-${invoice.invoice_number}.pdf`,
          mimeType: 'application/pdf',
          caption: messageBody,
          senderType: 'ai',
        });
      } else {
        await sendMessage({ accountId: account.id, chatId: chat.id, body: messageBody, senderType: 'ai' });
      }
    };
    try {
      await doSend();
    } catch (err) {
      console.error('[invoices] payment confirmation send failed, retrying in background for up to 2 minutes:', err.message);
      retryWhatsAppSend(doSend, { label: `payment confirmation for invoice ${invoice.invoice_number}` });
    }
  }

  const project = await createProjectFromPaidInvoice(invoice).catch((err) => {
    console.error('[invoices] auto-project-creation failed:', err.message);
    return null;
  });
  if (project) invoice.project_id = project.id;

  return invoice;
}

async function assertInvoiceOrgAccess(req) {
  const { rows } = await query('SELECT organization_id FROM invoices WHERE id = $1 AND deleted_at IS NULL', [req.params.id]);
  if (!rows[0]) throw new ApiError(404, 'Invoice not found');
  assertResourceOrgAccess(req, rows[0].organization_id);
}

export const updateInvoiceStatus = asyncHandler(async (req, res) => {
  await assertInvoiceOrgAccess(req);
  const { status } = z.object({ status: z.enum(['unpaid', 'paid', 'overdue', 'cancelled']) }).parse(req.body);

  if (status === 'paid') {
    const invoice = await markInvoicePaidRecord(req.params.id);
    return res.json({ invoice });
  }

  const invoice = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE invoices SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`,
      [req.params.id, status]
    );
    if (!rows[0]) throw new ApiError(404, 'Invoice not found');

    // 'paid' never reaches here — handled by markInvoicePaidRecord above
    // — so this only ever sets 'pending'/'overdue'/'cancelled', never
    // needs to touch paid_at.
    await client.query(`UPDATE payments SET status = $2::varchar WHERE invoice_id = $1`, [
      req.params.id,
      status === 'unpaid' ? 'pending' : status,
    ]);

    return rows[0];
  });

  if (status === 'cancelled') {
    fireAutomationEvent('invoice.cancelled', {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      clientId: invoice.client_id,
    }).catch((err) => console.error('[automation-events] invoice.cancelled failed:', err.message));
  }

  res.json({ invoice });
});

export const downloadInvoice = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM invoices WHERE id = $1', [req.params.id]);
  const invoice = rows[0];
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  assertResourceOrgAccess(req, invoice.organization_id);
  if (!invoice.pdf_path) throw new ApiError(404, 'No PDF generated for this invoice');

  await streamObjectToResponse(invoice.pdf_path, res, {
    filename: `${invoice.invoice_number}.pdf`,
    contentType: 'application/pdf',
  });
});

export const deleteInvoice = asyncHandler(async (req, res) => {
  const { rows } = await query('SELECT * FROM invoices WHERE id = $1', [req.params.id]);
  const invoice = rows[0];
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  assertResourceOrgAccess(req, invoice.organization_id);

  // documents.invoice_id cascades the knowledge-base entry automatically
  // (Phase 2); payments.invoice_id and time_entries.invoice_id both
  // SET NULL rather than cascade, so a deleted invoice's payment history
  // and billed time entries survive — the time entries become
  // uninvoiced again and can be billed on a future invoice.
  //
  // "Payment history" only means something for a payment that actually
  // happened — a still-pending/overdue payment tied to this invoice
  // isn't history, it's an amount nobody can collect against anymore
  // once the invoice is gone, and previously survived as a real orphan
  // forever (confirmed live: 5 such rows, no client, no invoice, still
  // silently counted in the dashboard's "Pending Payments" total).
  // Cancelling rather than deleting keeps the row itself as a record
  // that it existed, without it inflating anything still-outstanding.
  await query(
    `UPDATE payments SET status = 'cancelled' WHERE invoice_id = $1 AND status IN ('pending', 'overdue')`,
    [req.params.id]
  );
  await softDelete('invoice', req.params.id);

  res.status(204).send();
});
