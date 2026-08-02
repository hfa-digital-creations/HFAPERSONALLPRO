import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { generateInvoiceFiles, computeTotals } from '../services/documents.service.js';
import { indexDocument } from '../services/knowledge.service.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import { fireAutomationEvent } from '../services/automationEvents.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';
import { softDelete } from '../services/trash.service.js';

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
  const { rows } = await query(
    `SELECT i.*, c.name AS client_name
     FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id
     WHERE i.deleted_at IS NULL
     ORDER BY i.created_at DESC`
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

  let invoice = await withTransaction(async (client) => {
    const invoiceNumber = await nextInvoiceNumber(client);
    const { rows } = await client.query(
      `INSERT INTO invoices (client_id, project_id, proposal_id, invoice_number, items, subtotal, tax_rate, tax_amount, total_amount, due_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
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
  const invoice = await createInvoiceRecord({ ...body, createdBy: req.user.id });
  res.status(201).json({ invoice });
});

export const updateInvoiceStatus = asyncHandler(async (req, res) => {
  const { status } = z.object({ status: z.enum(['unpaid', 'paid', 'overdue', 'cancelled']) }).parse(req.body);

  const invoice = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE invoices SET status = $2, updated_at = now() WHERE id = $1 RETURNING *`,
      [req.params.id, status]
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
      `UPDATE payments SET status = $2::varchar, paid_at = CASE WHEN $2::varchar = 'paid' THEN now() ELSE paid_at END
       WHERE invoice_id = $1`,
      [req.params.id, status === 'unpaid' ? 'pending' : status]
    );

    return rows[0];
  });

  if (status === 'paid') {
    fireAutomationEvent('payment.received', {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      clientId: invoice.client_id,
      amount: invoice.total_amount,
    }).catch((err) => console.error('[automation-events] payment.received failed:', err.message));
  } else if (status === 'cancelled') {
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
