import { z } from 'zod';
import { query, withTransaction } from '../config/db.js';
import { generateInvoiceFiles, computeTotals } from '../services/documents.service.js';
import { indexDocument } from '../services/knowledge.service.js';
import { streamObjectToResponse } from '../services/storage.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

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

export const createInvoice = asyncHandler(async (req, res) => {
  const body = invoiceSchema.parse(req.body);
  const { subtotal, taxAmount, total } = computeTotals(body.items, body.taxRate);

  let clientName = null;
  if (body.clientId) {
    const { rows } = await query('SELECT name FROM clients WHERE id = $1', [body.clientId]);
    clientName = rows[0]?.name ?? null;
  }

  let invoice = await withTransaction(async (client) => {
    const invoiceNumber = await nextInvoiceNumber(client);
    const { rows } = await client.query(
      `INSERT INTO invoices (client_id, project_id, proposal_id, invoice_number, items, subtotal, tax_rate, tax_amount, total_amount, due_date, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        body.clientId || null,
        body.projectId || null,
        body.proposalId || null,
        invoiceNumber,
        JSON.stringify(body.items),
        subtotal,
        body.taxRate,
        taxAmount,
        total,
        body.dueDate || null,
        req.user.id,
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
    [body.clientId || null, body.projectId || null, invoice.id, total, body.dueDate || null]
  );

  indexDocument({
    title: `Invoice ${invoice.invoice_number}${clientName ? ` for ${clientName}` : ''}`,
    kind: 'invoice',
    invoiceId: invoice.id,
    clientId: body.clientId,
    filePath: pdfPath,
    mimeType: 'application/pdf',
    createdBy: req.user.id,
    content: `Invoice ${invoice.invoice_number} for ${clientName || 'unspecified client'}. Total: ${total}.`,
  }).catch((err) => console.error('[knowledge] failed to index invoice:', err.message));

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

    await client.query(
      `UPDATE payments SET status = $2, paid_at = CASE WHEN $2 = 'paid' THEN now() ELSE paid_at END
       WHERE invoice_id = $1`,
      [req.params.id, status === 'unpaid' ? 'pending' : status]
    );

    return rows[0];
  });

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
