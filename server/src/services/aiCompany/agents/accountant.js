import { query } from '../../../config/db.js';
import { ai, whatsappClient, logClientActivity, orgName } from '../helpers.js';

/**
 * AI Accountant: polite payment reminders for overdue invoices, at most
 * once every few days per invoice, with the payment link when there is one.
 */

async function chaseInvoices(_input, ctx) {
  const { rows } = await query(
    `SELECT i.id, i.invoice_number, i.total_amount, i.due_date, i.payment_link_url, c.id AS client_id, c.name, c.preferred_language,
            (current_date - i.due_date) AS days_late
     FROM invoices i JOIN clients c ON c.id = i.client_id
     WHERE i.organization_id = $1 AND i.deleted_at IS NULL AND i.status IN ('unpaid', 'overdue') AND i.due_date < current_date
       AND c.phone IS NOT NULL AND c.phone <> ''
       AND NOT EXISTS (SELECT 1 FROM client_activities a WHERE a.client_id = c.id AND a.content LIKE 'AI payment reminder%' || i.invoice_number || '%'
                       AND a.created_at > now() - ($2 || ' days')::interval)
     ORDER BY i.due_date LIMIT 20`,
    [ctx.organizationId, String(ctx.limits.invoiceReminderEveryDays)]
  );
  if (!rows.length) return { summary: 'No overdue invoices need a reminder today.', skipped: true };
  const company = await orgName(ctx.organizationId);
  const out = [];
  for (const inv of rows) {
    const amount = `₹${Number(inv.total_amount).toLocaleString('en-IN')}`;
    const text = await ai(
      `Write a polite WhatsApp payment reminder from ${company} to ${inv.name}. Invoice ${inv.invoice_number}, ${amount}, ${inv.days_late} day(s) past due.${inv.payment_link_url ? ` Payment link: ${inv.payment_link_url}` : ''}
${inv.preferred_language === 'en' ? 'Simple English.' : 'Tanglish + simple English.'} 2-4 lines, respectful, never threatening, thank them. Include the amount and invoice number exactly. Return only the text.`
    );
    const sent = await whatsappClient(ctx, inv.client_id, text);
    if (sent.sent) await logClientActivity(inv.client_id, `AI payment reminder for ${inv.invoice_number} (${amount}):\n${text}`);
    out.push({ invoice: inv.invoice_number, client: inv.name, amount, daysLate: inv.days_late, ...sent });
  }
  return { summary: `${ctx.dryRun ? 'Dry run: drafted' : 'Sent'} ${out.filter((o) => o.sent || o.simulated).length} payment reminder(s).`, output: { out } };
}

export const accountant = {
  name: 'AI Accountant',
  role: 'Chases overdue invoices politely on WhatsApp',
  tasks: { chase_invoices: chaseInvoices },
};
