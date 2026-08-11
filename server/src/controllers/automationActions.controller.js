import { z } from 'zod';
import { query } from '../config/db.js';
import { generateReceiptFiles } from '../services/documents.service.js';
import { getObjectBuffer } from '../services/storage.service.js';
import { sendEmail } from '../services/email.service.js';
import { notifyUser } from '../services/notification.service.js';
import { sendMessageByPhone } from '../services/whatsappWeb.service.js';
import { getIo } from '../sockets/index.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/apiError.js';

// Everything here is called by n8n's own HTTP Request nodes (see
// docs/n8n-templates/client-payment-automation.json), gated by
// requireServiceKey at the router level, not a logged-in user — so
// unlike the equivalent user-facing controllers, there's no req.user to
// attribute writes to (created_by lands as NULL, meaning "automation",
// the same convention client_activities.created_by's own nullable FK
// already supports).

export const generateInvoiceReceipt = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT i.*, c.name AS client_name FROM invoices i LEFT JOIN clients c ON c.id = i.client_id WHERE i.id = $1`,
    [req.params.id]
  );
  const invoice = rows[0];
  if (!invoice) throw new ApiError(404, 'Invoice not found');

  const body = z
    .object({ paymentMethod: z.string().optional(), transactionId: z.string().optional() })
    .parse(req.body || {});

  const { pdfPath } = await generateReceiptFiles(invoice, invoice.client_name, body);
  res.json({ pdfPath, invoiceId: invoice.id });
});

export const sendInvoiceReceipt = asyncHandler(async (req, res) => {
  const { rows } = await query(
    `SELECT i.*, c.name AS client_name, c.email AS client_email FROM invoices i
     LEFT JOIN clients c ON c.id = i.client_id WHERE i.id = $1`,
    [req.params.id]
  );
  const invoice = rows[0];
  if (!invoice) throw new ApiError(404, 'Invoice not found');
  if (!invoice.client_email) throw new ApiError(400, 'This invoice has no client email on file to send a receipt to.');

  const receiptPath = `receipts/${invoice.id}.pdf`;
  const pdfBuffer = await getObjectBuffer(receiptPath); // 404s with a clear reason if /receipt wasn't called first

  const result = await sendEmail({
    to: invoice.client_email,
    subject: `Payment Receipt — Invoice ${invoice.invoice_number}`,
    text: `Hi ${invoice.client_name || 'there'},\n\nThank you for your payment of ₹${Number(invoice.total_amount).toLocaleString('en-IN')} for invoice ${invoice.invoice_number}. Your receipt is attached.\n\n— HFA Digital Creations`,
    attachments: [{ filename: `receipt-${invoice.invoice_number}.pdf`, content: pdfBuffer }],
  });

  if (!result.sent) throw new ApiError(502, `Receipt email not sent: ${result.reason}`);
  res.json({ sent: true, to: invoice.client_email });
});

const activitySchema = z.object({
  type: z.enum(['note', 'call', 'meeting', 'email', 'status_change']).default('note'),
  content: z.string().min(1),
});

export const addClientActivity = asyncHandler(async (req, res) => {
  const body = activitySchema.parse(req.body);
  const { rows } = await query(
    `INSERT INTO client_activities (client_id, type, content, created_by) VALUES ($1, $2, $3, NULL) RETURNING *`,
    [req.params.id, body.type, body.content]
  );
  if (!rows[0]) throw new ApiError(404, 'Client not found');
  res.status(201).json({ activity: rows[0] });
});

const notifySchema = z
  .object({
    userId: z.string().uuid().optional(),
    role: z.enum(['super_admin', 'owner', 'admin', 'employee']).optional(),
    title: z.string().min(1),
    body: z.string().optional(),
    link: z.string().optional(),
  })
  .refine((v) => v.userId || v.role, { message: 'userId or role is required' });

export const notifyFromWorkflow = asyncHandler(async (req, res) => {
  const body = notifySchema.parse(req.body);
  const userIds = body.userId
    ? [body.userId]
    : (await query('SELECT id FROM users WHERE role = $1 AND is_active = true', [body.role])).rows.map((r) => r.id);

  if (userIds.length === 0) throw new ApiError(404, 'No matching users to notify');

  await Promise.all(userIds.map((id) => notifyUser(id, { title: body.title, body: body.body, link: body.link })));
  res.json({ notified: userIds.length });
});

export const pingDashboardRefresh = asyncHandler(async (req, res) => {
  // Genuinely optional — the Dashboard already polls every 30s on its
  // own — but cheap, and a workflow can use it for "no manual refresh"
  // without waiting out the poll interval.
  getIo()?.emit('dashboard:refresh');
  res.status(204).send();
});

const whatsappWebSendSchema = z.object({
  accountId: z.string().uuid(),
  phone: z.string().min(8),
  body: z.string().min(1),
});

// Reuses whatsappWeb.service.js#sendMessageByPhone unchanged — the same
// function the internal WhatsApp Web module itself would call, so an
// n8n-triggered send is indistinguishable from any other outbound
// message once it lands in a chat. Deliberately scoped to text only —
// no bulk/broadcast entry point exists here, matching the explicit
// no-bulk-features decision this whole module was scoped around.
export const sendWhatsappWebMessage = asyncHandler(async (req, res) => {
  const body = whatsappWebSendSchema.parse(req.body);
  const message = await sendMessageByPhone({ ...body, senderType: 'ai' });
  res.status(201).json({ message });
});
