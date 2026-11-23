import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { Document, Packer, Paragraph, Table, TableRow, TableCell, TextRun, HeadingLevel, WidthType } from 'docx';
import { uploadBuffer } from './storage.service.js';
import { renderQuotationPdf, renderReceiptPdf } from './quotationPdf.service.js';

const COMPANY_NAME = 'HFA Digital Creations';

// "Rs." not "₹" deliberately — pdf-lib's standard Helvetica font only
// supports WinAnsi encoding, which has no Rupee sign glyph; drawing it
// would throw the same kind of encoding error the offer-letter "\n" bug
// did. DOCX (Word) isn't affected, but keeping both renderers consistent.
function formatCurrency(value) {
  return `Rs. ${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Renders a proposal/invoice as a single-page PDF using pdf-lib (no headless
 * browser dependency — keeps the server lightweight to deploy).
 */
async function renderPdf({ docTitle, docNumber, clientName, items, subtotal, taxRate, taxAmount, total, notes }) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  let y = 792;

  const draw = (text, { size = 11, bold = false, color = rgb(0.1, 0.1, 0.12), x = margin } = {}) => {
    page.drawText(text, { x, y, size, font: bold ? boldFont : font, color });
    y -= size + 8;
  };

  draw(COMPANY_NAME, { size: 20, bold: true });
  draw('AI Operating System for HFA Digital Creations', { size: 10, color: rgb(0.4, 0.4, 0.45) });
  y -= 10;

  draw(docTitle, { size: 16, bold: true });
  draw(`${docNumber ? `No: ${docNumber}` : ''}  Date: ${new Date().toLocaleDateString('en-IN')}`, {
    size: 10,
    color: rgb(0.4, 0.4, 0.45),
  });
  y -= 6;

  draw(`Client: ${clientName || 'N/A'}`, { size: 12, bold: true });
  y -= 10;

  // Table header
  const cols = { desc: margin, qty: 340, price: 410, total: 490 };
  draw('', {});
  y += 8;
  page.drawText('Description', { x: cols.desc, y, size: 10, font: boldFont });
  page.drawText('Qty', { x: cols.qty, y, size: 10, font: boldFont });
  page.drawText('Price', { x: cols.price, y, size: 10, font: boldFont });
  page.drawText('Total', { x: cols.total, y, size: 10, font: boldFont });
  y -= 8;
  page.drawLine({ start: { x: margin, y }, end: { x: 545, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
  y -= 16;

  for (const item of items) {
    const lineTotal = Number(item.quantity) * Number(item.unitPrice);
    page.drawText(String(item.description).slice(0, 55), { x: cols.desc, y, size: 10, font });
    page.drawText(String(item.quantity), { x: cols.qty, y, size: 10, font });
    page.drawText(formatCurrency(item.unitPrice), { x: cols.price, y, size: 10, font });
    page.drawText(formatCurrency(lineTotal), { x: cols.total, y, size: 10, font });
    y -= 20;
  }

  y -= 6;
  page.drawLine({ start: { x: 350, y }, end: { x: 545, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
  y -= 18;

  const totalsX = 410;
  page.drawText('Subtotal', { x: totalsX, y, size: 10, font });
  page.drawText(formatCurrency(subtotal), { x: 490, y, size: 10, font });
  y -= 16;

  page.drawText(`Tax (${taxRate}%)`, { x: totalsX, y, size: 10, font });
  page.drawText(formatCurrency(taxAmount), { x: 490, y, size: 10, font });
  y -= 16;

  page.drawText('Total', { x: totalsX, y, size: 12, font: boldFont });
  page.drawText(formatCurrency(total), { x: 490, y, size: 12, font: boldFont });
  y -= 30;

  if (notes) {
    page.drawText('Notes:', { x: margin, y, size: 10, font: boldFont });
    y -= 16;
    page.drawText(String(notes).slice(0, 500), { x: margin, y, size: 9, font, color: rgb(0.3, 0.3, 0.35) });
  }

  return Buffer.from(await pdfDoc.save());
}

async function renderDocx({ docTitle, docNumber, clientName, items, subtotal, taxRate, taxAmount, total, notes }) {
  const rows = [
    new TableRow({
      children: ['Description', 'Qty', 'Price', 'Total'].map(
        (h) => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: h, bold: true })] })] })
      ),
    }),
    ...items.map(
      (item) =>
        new TableRow({
          children: [
            new Paragraph(String(item.description)),
            new Paragraph(String(item.quantity)),
            new Paragraph(formatCurrency(item.unitPrice)),
            new Paragraph(formatCurrency(Number(item.quantity) * Number(item.unitPrice))),
          ].map((p) => new TableCell({ children: [p] })),
        })
    ),
  ];

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: COMPANY_NAME, heading: HeadingLevel.TITLE }),
          new Paragraph({ text: docTitle, heading: HeadingLevel.HEADING_1 }),
          new Paragraph(`${docNumber ? `No: ${docNumber} | ` : ''}Date: ${new Date().toLocaleDateString('en-IN')}`),
          new Paragraph({ text: `Client: ${clientName || 'N/A'}`, spacing: { after: 200 } }),
          new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows }),
          new Paragraph({ text: '', spacing: { after: 200 } }),
          new Paragraph(`Subtotal: ${formatCurrency(subtotal)}`),
          new Paragraph(`Tax (${taxRate}%): ${formatCurrency(taxAmount)}`),
          new Paragraph({ children: [new TextRun({ text: `Total: ${formatCurrency(total)}`, bold: true })] }),
          ...(notes ? [new Paragraph({ text: '', spacing: { before: 200 } }), new Paragraph(`Notes: ${notes}`)] : []),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

function computeTotals(items, taxRate = 0) {
  const subtotal = items.reduce((sum, i) => sum + Number(i.quantity) * Number(i.unitPrice), 0);
  const taxAmount = Math.round(subtotal * (Number(taxRate) / 100) * 100) / 100;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;
  return { subtotal, taxAmount, total };
}

export async function generateProposalFiles(proposal, clientName, clientCompany, clientPhone) {
  const params = {
    docTitle: proposal.title,
    docNumber: null,
    clientName,
    items: proposal.items,
    subtotal: proposal.subtotal,
    taxRate: proposal.tax_rate,
    taxAmount: proposal.tax_amount,
    total: proposal.total_amount,
    notes: proposal.notes,
  };

  // The PDF uses the new multi-page orange/white Poppins template (real
  // ₹ glyphs, "Understanding Your Requirement"/"Scope of Work" sections
  // when a WhatsApp-AI-gathered narrative exists — gracefully omitted
  // for a manually-created proposal that has none). DOCX keeps the
  // original simple single-page renderer; only the PDF was asked to be
  // redesigned.
  const [pdfBuffer, docxBuffer] = await Promise.all([
    renderQuotationPdf({
      ...params,
      docNumber: `QUO-${new Date(proposal.created_at).getFullYear()}-${proposal.id.slice(0, 6).toUpperCase()}`,
      companyName: clientCompany,
      requirementNarrative: proposal.requirement_narrative,
      budget: proposal.client_budget,
      budgetFit: proposal.budget_fit,
      budgetNote: proposal.budget_note,
      projectTimeline: proposal.project_timeline,
      deliverables: proposal.deliverables,
      discountPercent: proposal.discount_percent,
      contactPhone: clientPhone,
    }),
    renderDocx(params),
  ]);

  const pdfPath = `proposals/${proposal.id}.pdf`;
  const docxPath = `proposals/${proposal.id}.docx`;
  await Promise.all([
    uploadBuffer(pdfPath, pdfBuffer, 'application/pdf'),
    uploadBuffer(docxPath, docxBuffer, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  ]);

  return { pdfPath, docxPath };
}

export async function generateInvoiceFiles(invoice, clientName) {
  const params = {
    docTitle: 'Invoice',
    docNumber: invoice.invoice_number,
    clientName,
    items: invoice.items,
    subtotal: invoice.subtotal,
    taxRate: invoice.tax_rate,
    taxAmount: invoice.tax_amount,
    total: invoice.total_amount,
    notes: null,
  };

  const pdfBuffer = await renderPdf(params);
  const pdfPath = `invoices/${invoice.id}.pdf`;
  await uploadBuffer(pdfPath, pdfBuffer, 'application/pdf');

  return { pdfPath };
}

// Client Payment Automation's "Generate Receipt" step (Phase 61). Now
// shares renderQuotationPdf's orange/white, Poppins-typeset branded
// template (via renderReceiptPdf) instead of the older plain
// black-and-white renderPdf() — the receipt is the client's last
// touchpoint after paying, so it should look like the same document set
// as the quotation they just paid, not a visually unrelated one. The
// original spec also asked for a company logo, a digital signature, and
// a QR code on the receipt — pdf-lib rendering here doesn't support
// embedding images/signatures at all (no PDF templates in this app do),
// so those are named here as real, deliberately deferred scope rather
// than silently promised and not delivered.
export async function generateReceiptFiles(invoice, clientName, { receiptNumber, paymentMethod, transactionId, contactPhone } = {}) {
  const pdfBuffer = await renderReceiptPdf({
    receiptNumber: receiptNumber || `RCPT-${invoice.invoice_number}`,
    invoiceNumber: invoice.invoice_number,
    clientName,
    items: invoice.items,
    subtotal: invoice.subtotal,
    taxRate: invoice.tax_rate,
    taxAmount: invoice.tax_amount,
    total: invoice.total_amount,
    paymentMethod,
    transactionId,
    paidDate: invoice.updated_at,
    contactPhone,
  });
  const pdfPath = `receipts/${invoice.id}.pdf`;
  await uploadBuffer(pdfPath, pdfBuffer, 'application/pdf');

  return { pdfPath };
}

function wrapText(text, font, size, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function renderLetterPdf({ title, bodyParagraphs }) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  const maxWidth = 495;
  let y = 792;

  page.drawText(COMPANY_NAME, { x: margin, y, size: 18, font: boldFont });
  y -= 30;
  page.drawText(title, { x: margin, y, size: 13, font: boldFont, color: rgb(0.3, 0.3, 0.35) });
  y -= 20;
  page.drawText(new Date().toLocaleDateString('en-IN'), { x: margin, y, size: 10, font, color: rgb(0.5, 0.5, 0.55) });
  y -= 30;

  for (const paragraph of bodyParagraphs) {
    // pdf-lib's WinAnsi encoder throws on raw "\n" — split into hard lines
    // first so a paragraph with an embedded newline can't crash rendering.
    for (const hardLine of paragraph.split('\n')) {
      const lines = wrapText(hardLine, font, 11, maxWidth);
      for (const line of lines) {
        page.drawText(line, { x: margin, y, size: 11, font });
        y -= 16;
      }
    }
    y -= 10;
  }

  return Buffer.from(await pdfDoc.save());
}

export async function generateOfferLetterFiles(employee) {
  const bodyParagraphs = [
    `Dear ${employee.name},`,
    `We are pleased to offer you the position of ${employee.role_title || 'Team Member'} at ${COMPANY_NAME}, in the ${employee.department || 'General'} department, starting ${new Date(employee.joined_on).toLocaleDateString('en-IN')}.`,
    employee.monthly_salary
      ? `Your monthly compensation will be ${formatCurrency(employee.monthly_salary)}, subject to applicable deductions.`
      : 'Compensation details will be shared separately.',
    `We are excited to have you join the team and look forward to your contributions.`,
    'Sincerely,',
    COMPANY_NAME,
  ];

  const pdfBuffer = await renderLetterPdf({ title: 'Offer Letter', bodyParagraphs });
  const pdfPath = `hr/offer-${employee.id}.pdf`;
  await uploadBuffer(pdfPath, pdfBuffer, 'application/pdf');

  return { pdfPath };
}

async function renderPayslipPdf({ employee, periodLabel, grossPay, deductions, netPay, items = [] }) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  let y = 792;

  const draw = (text, { size = 11, bold = false, color = rgb(0.1, 0.1, 0.12), x = margin } = {}) => {
    page.drawText(text, { x, y, size, font: bold ? boldFont : font, color });
    y -= size + 8;
  };

  draw(COMPANY_NAME, { size: 20, bold: true });
  draw('AI Operating System for HFA Digital Creations', { size: 10, color: rgb(0.4, 0.4, 0.45) });
  y -= 10;

  draw('Payslip', { size: 16, bold: true });
  draw(`Period: ${periodLabel}  Date: ${new Date().toLocaleDateString('en-IN')}`, {
    size: 10,
    color: rgb(0.4, 0.4, 0.45),
  });
  y -= 6;

  draw(`Employee: ${employee.name}`, { size: 12, bold: true });
  draw(`${employee.role_title || 'Team Member'}${employee.department ? ` — ${employee.department}` : ''}`, {
    size: 10,
    color: rgb(0.4, 0.4, 0.45),
  });
  y -= 10;

  const rowsX = { label: margin, value: 490 };

  // Itemized breakdown only renders when a salary structure was actually
  // configured for this employee (Phase 38) — employees still on the flat
  // monthly_salary fallback get the same Gross/Deductions/Net-only layout
  // this PDF has always used.
  const earnings = items.filter((i) => i.component_type === 'earning');
  const deductionItems = items.filter((i) => i.component_type === 'deduction');
  if (items.length > 0) {
    page.drawLine({ start: { x: margin, y }, end: { x: 545, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
    y -= 18;
    draw('Earnings', { size: 10, bold: true, color: rgb(0.4, 0.4, 0.45) });
    for (const item of earnings) {
      page.drawText(item.component_name, { x: rowsX.label, y, size: 10, font });
      page.drawText(formatCurrency(item.amount), { x: rowsX.value, y, size: 10, font });
      y -= 16;
    }
    y -= 6;
    draw('Deductions', { size: 10, bold: true, color: rgb(0.4, 0.4, 0.45) });
    for (const item of deductionItems) {
      page.drawText(item.component_name, { x: rowsX.label, y, size: 10, font });
      page.drawText(formatCurrency(item.amount), { x: rowsX.value, y, size: 10, font });
      y -= 16;
    }
    y -= 4;
  }

  page.drawLine({ start: { x: margin, y }, end: { x: 545, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
  y -= 20;

  page.drawText('Gross Pay', { x: rowsX.label, y, size: 11, font });
  page.drawText(formatCurrency(grossPay), { x: rowsX.value, y, size: 11, font });
  y -= 20;

  page.drawText('Deductions', { x: rowsX.label, y, size: 11, font });
  page.drawText(formatCurrency(deductions), { x: rowsX.value, y, size: 11, font });
  y -= 20;

  page.drawLine({ start: { x: 350, y }, end: { x: 545, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
  y -= 18;

  page.drawText('Net Pay', { x: rowsX.label, y, size: 13, font: boldFont });
  page.drawText(formatCurrency(netPay), { x: rowsX.value, y, size: 13, font: boldFont });

  return Buffer.from(await pdfDoc.save());
}

export async function generatePayslipFiles(payslip, employee, periodLabel, items = []) {
  const pdfBuffer = await renderPayslipPdf({
    employee,
    periodLabel,
    grossPay: payslip.gross_pay,
    deductions: payslip.deductions,
    netPay: payslip.net_pay,
    items,
  });
  const pdfPath = `payroll/${payslip.id}.pdf`;
  await uploadBuffer(pdfPath, pdfBuffer, 'application/pdf');
  return { pdfPath };
}

function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

export async function generateTimesheetPdfBuffer(projectName, rows) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  let y = 792;

  const draw = (text, { size = 11, bold = false, color = rgb(0.1, 0.1, 0.12), x = margin } = {}) => {
    page.drawText(text, { x, y, size, font: bold ? boldFont : font, color });
    y -= size + 8;
  };

  draw(COMPANY_NAME, { size: 20, bold: true });
  draw(`Timesheet — ${projectName}`, { size: 14, bold: true });
  draw(`Generated ${new Date().toLocaleDateString('en-IN')}`, { size: 10, color: rgb(0.4, 0.4, 0.45) });
  y -= 10;

  const cols = { name: margin, total: 340, billable: 460 };
  page.drawText('Team Member', { x: cols.name, y, size: 10, font: boldFont });
  page.drawText('Total', { x: cols.total, y, size: 10, font: boldFont });
  page.drawText('Billable', { x: cols.billable, y, size: 10, font: boldFont });
  y -= 8;
  page.drawLine({ start: { x: margin, y }, end: { x: 545, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
  y -= 16;

  let totalAll = 0;
  let billableAll = 0;
  for (const r of rows) {
    page.drawText(String(r.user_name).slice(0, 40), { x: cols.name, y, size: 10, font });
    page.drawText(formatDuration(r.total_minutes), { x: cols.total, y, size: 10, font });
    page.drawText(formatDuration(r.billable_minutes), { x: cols.billable, y, size: 10, font });
    totalAll += r.total_minutes;
    billableAll += r.billable_minutes;
    y -= 20;
  }

  y -= 6;
  page.drawLine({ start: { x: 300, y }, end: { x: 545, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
  y -= 18;

  page.drawText('Total', { x: cols.name, y, size: 12, font: boldFont });
  page.drawText(formatDuration(totalAll), { x: cols.total, y, size: 12, font: boldFont });
  page.drawText(formatDuration(billableAll), { x: cols.billable, y, size: 12, font: boldFont });

  return Buffer.from(await pdfDoc.save());
}

// Generic report PDF — used by all six Phase 52 report types. Every
// other PDF generator in this file assumes a single page; reports can
// genuinely exceed one A4 page's ~35-row capacity (e.g. a 90-day daily
// report, or a full campaign/employee list), so this is the one
// generator here with real pagination: checkPageBreak() runs before
// each row and starts a fresh page (re-drawing the column header) once
// y crosses the bottom margin.
export async function generateReportPdfBuffer(title, dateRangeLabel, columns, rows, summary = null) {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  const pageWidth = 595.28;
  const usableWidth = pageWidth - margin * 2;
  const bottomMargin = 60;
  const rowHeight = 16;
  const rowFontSize = 8;

  const fallbackWidth = usableWidth / columns.length;
  const colX = [];
  let x = margin;
  for (const c of columns) {
    colX.push(x);
    x += c.width || fallbackWidth;
  }

  let page = pdfDoc.addPage([pageWidth, 841.89]); // A4
  let y = 792;

  const draw = (text, { size = 11, bold = false, color = rgb(0.1, 0.1, 0.12), x: tx = margin } = {}) => {
    page.drawText(text, { x: tx, y, size, font: bold ? boldFont : font, color });
    y -= size + 8;
  };

  const truncate = (str, width) => {
    const maxChars = Math.max(4, Math.floor((width || fallbackWidth) / 4.5));
    return str.length > maxChars ? `${str.slice(0, maxChars - 1)}…` : str;
  };

  const drawColumnHeaderRow = () => {
    columns.forEach((c, i) => {
      page.drawText(c.label, { x: colX[i], y, size: rowFontSize, font: boldFont });
    });
    y -= 8;
    page.drawLine({ start: { x: margin, y }, end: { x: pageWidth - margin, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.75) });
    y -= rowHeight;
  };

  const checkPageBreak = () => {
    if (y < bottomMargin) {
      page = pdfDoc.addPage([pageWidth, 841.89]);
      y = 792;
      drawColumnHeaderRow();
    }
  };

  const drawDataRow = (row, { bold = false } = {}) => {
    columns.forEach((c, i) => {
      const value = row[c.key];
      const text = value === null || value === undefined ? '—' : String(value);
      page.drawText(truncate(text, c.width), {
        x: colX[i],
        y,
        size: rowFontSize,
        font: bold ? boldFont : font,
      });
    });
    y -= rowHeight;
  };

  draw(COMPANY_NAME, { size: 20, bold: true });
  draw(title, { size: 14, bold: true });
  draw(`Range: ${dateRangeLabel} — Generated ${new Date().toLocaleDateString('en-IN')}`, {
    size: 10,
    color: rgb(0.4, 0.4, 0.45),
  });
  y -= 10;

  drawColumnHeaderRow();

  for (const row of rows) {
    checkPageBreak();
    drawDataRow(row);
  }

  if (summary) {
    checkPageBreak();
    y -= 6;
    drawDataRow(summary, { bold: true });
  }

  return Buffer.from(await pdfDoc.save());
}

export { computeTotals };
