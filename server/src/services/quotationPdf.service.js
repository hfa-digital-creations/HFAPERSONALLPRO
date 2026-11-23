import { PDFDocument, rgb } from 'pdf-lib';
import fontkitPkg from '@pdf-lib/fontkit';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const fontkit = fontkitPkg.default || fontkitPkg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.join(__dirname, '../assets/fonts');

const COMPANY_NAME = 'HFA Digital Creations';
const COMPANY_WEBSITE = 'hfadigitalcreations.com';
const UDYAM_REG_NO = 'UDYAM-TN-20-0193734';

// Tailwind orange-500-ish, matching this app's own UI accent color.
const ORANGE = rgb(0.976, 0.451, 0.086);
const ORANGE_DARK = rgb(0.8, 0.34, 0.02);
const ORANGE_TINT = rgb(1, 0.955, 0.91);
const DARK = rgb(0.09, 0.09, 0.11);
const GRAY = rgb(0.42, 0.42, 0.47);
const LIGHT_GRAY = rgb(0.88, 0.88, 0.9);
const WHITE = rgb(1, 1, 1);

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 50;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM_MARGIN = 70;

// Client-facing label for each budgetFit tier the AI generator can pick
// (quotationGenerator.service.js) — deliberately no red/green/amber here,
// the template is orange/white only, so tier is communicated by wording,
// not color.
const BUDGET_FIT_LABELS = {
  within_budget: 'Full Scope — Fits Your Budget',
  reduced_to_fit: 'Phased Plan — Scoped To Your Budget',
  minimum_viable: 'Starter Plan — A Realistic First Step',
  budget_unclear: 'Recommended Plan',
};

// Poppins' Google-Fonts "latin" subset (regular text) has no Indian
// Rupee glyph — confirmed directly via fontkit (glyphForCodePoint(0x20B9)
// returns glyph 0/.notdef on the latin subset). Only the "devanagari"
// subset carries a real ₹ glyph, and that subset in turn has no Latin
// digits/letters of its own — Google Fonts subsets are non-overlapping
// by design. So every money amount is drawn as two adjacent runs: "₹"
// from the devanagari-subset font, then the digits from the latin-subset
// font, positioned back-to-back using the ₹ glyph's own measured width.
function loadFonts() {
  const read = (name) => readFileSync(path.join(FONT_DIR, name));
  return {
    regular: read('Poppins-Regular.woff'),
    semibold: read('Poppins-SemiBold.woff'),
    bold: read('Poppins-Bold.woff'),
    rupeeRegular: read('Poppins-Devanagari-Regular.woff'),
    rupeeBold: read('Poppins-Devanagari-Bold.woff'),
  };
}

function formatAmount(value) {
  return Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Greedy word-wrap using the font's own measured widths — pdf-lib has no
// built-in text flow, so every multi-line paragraph in this template
// (requirement narrative, scope descriptions, terms) goes through this.
function wrapText(text, font, size, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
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

/**
 * Renders a multi-page, orange/white, Poppins-typeset quotation/proposal
 * PDF — a genuine detailed report (cover, requirement understanding,
 * scope of work, pricing, terms), not the old single-page black-and-white
 * line-item sheet. Used for every proposal in the app (manual and
 * AI-generated), via documents.service.js#generateProposalFiles.
 *
 * `requirementNarrative`, `budget`, and `scopeNotes` are optional — a
 * manually-created proposal (no WhatsApp AI conversation behind it) just
 * skips those sections gracefully rather than showing empty ones.
 */
export async function renderQuotationPdf({
  docTitle,
  docNumber,
  clientName,
  companyName,
  items,
  subtotal,
  taxRate,
  taxAmount,
  total,
  notes,
  requirementNarrative,
  budget,
  budgetFit,
  budgetNote,
  projectTimeline,
  deliverables,
  discountPercent,
  contactPhone,
}) {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const fontBytes = loadFonts();
  const [regular, semibold, bold, rupeeRegular, rupeeBold] = await Promise.all([
    pdfDoc.embedFont(fontBytes.regular),
    pdfDoc.embedFont(fontBytes.semibold),
    pdfDoc.embedFont(fontBytes.bold),
    pdfDoc.embedFont(fontBytes.rupeeRegular),
    pdfDoc.embedFont(fontBytes.rupeeBold),
  ]);

  let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H;
  let pageNum = 1;

  function newPage() {
    page = pdfDoc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
    pageNum += 1;
    drawFooter();
  }

  // Returns true when it actually broke to a fresh page, so callers that
  // redraw a running header (the pricing table) know to do so.
  function checkPageBreak(neededHeight) {
    if (y - neededHeight < BOTTOM_MARGIN) {
      newPage();
      return true;
    }
    return false;
  }

  function drawFooter() {
    const footerY = 34;
    page.drawLine({ start: { x: MARGIN, y: footerY + 14 }, end: { x: PAGE_W - MARGIN, y: footerY + 14 }, thickness: 0.5, color: LIGHT_GRAY });
    page.drawText(`${COMPANY_NAME} — ${COMPANY_WEBSITE}`, { x: MARGIN, y: footerY, size: 8, font: regular, color: GRAY });
    const pageLabel = `Page ${pageNum}`;
    const w = regular.widthOfTextAtSize(pageLabel, 8);
    page.drawText(pageLabel, { x: PAGE_W - MARGIN - w, y: footerY, size: 8, font: regular, color: GRAY });
  }

  // Draws "₹" + amount as two adjacent runs (see loadFonts' comment).
  // Returns the total rendered width, for right-aligned callers.
  function drawMoney(amountText, x, drawY, { size = 11, bold: isBold = false } = {}) {
    const rupeeFont = isBold ? rupeeBold : rupeeRegular;
    const numberFont = isBold ? bold : regular;
    page.drawText('₹', { x, y: drawY, size, font: rupeeFont, color: DARK });
    const rupeeW = rupeeFont.widthOfTextAtSize('₹', size);
    page.drawText(amountText, { x: x + rupeeW + 2, y: drawY, size, font: numberFont, color: DARK });
    return rupeeW + 2 + numberFont.widthOfTextAtSize(amountText, size);
  }

  function drawParagraph(text, { size = 10, font = regular, color = DARK, maxWidth = CONTENT_W, lineHeight = 15, x = MARGIN } = {}) {
    const lines = wrapText(text, font, size, maxWidth);
    for (const line of lines) {
      checkPageBreak(lineHeight);
      page.drawText(line, { x, y, size, font, color });
      y -= lineHeight;
    }
  }

  function drawSectionHeading(title) {
    checkPageBreak(50);
    y -= 8;
    page.drawRectangle({ x: MARGIN, y: y - 4, width: 4, height: 20, color: ORANGE });
    page.drawText(title, { x: MARGIN + 14, y, size: 15, font: bold, color: DARK });
    y -= 30;
  }

  // Small orange-outline pill used for the plan-tier label — text-only
  // signal (no red/green/amber) since the template is orange/white only.
  function drawBadge(text) {
    checkPageBreak(26);
    const size = 9.5;
    const paddingX = 10;
    const w = semibold.widthOfTextAtSize(text, size) + paddingX * 2;
    page.drawRectangle({ x: MARGIN, y: y - 6, width: w, height: 20, color: ORANGE_TINT });
    page.drawText(text, { x: MARGIN + paddingX, y, size, font: semibold, color: ORANGE_DARK });
    y -= 32;
  }

  function drawBulletList(list, { size = 10, lineHeight = 15, indent = 14 } = {}) {
    for (const raw of list) {
      const lines = wrapText(raw, regular, size, CONTENT_W - indent);
      if (lines.length === 0) continue;
      checkPageBreak(lineHeight);
      page.drawText('•', { x: MARGIN, y, size, font: bold, color: ORANGE_DARK });
      page.drawText(lines[0], { x: MARGIN + indent, y, size, font: regular, color: DARK });
      y -= lineHeight;
      for (let i = 1; i < lines.length; i += 1) {
        checkPageBreak(lineHeight);
        page.drawText(lines[i], { x: MARGIN + indent, y, size, font: regular, color: DARK });
        y -= lineHeight;
      }
    }
  }

  // Same shape as drawBulletList but numbered — used for the ordered
  // "Our Process" steps, where sequence is the point.
  function drawNumberedList(list, { size = 10, lineHeight = 15, indent = 20 } = {}) {
    list.forEach((raw, idx) => {
      const marker = `${idx + 1}.`;
      const lines = wrapText(raw, regular, size, CONTENT_W - indent);
      if (lines.length === 0) return;
      checkPageBreak(lineHeight);
      page.drawText(marker, { x: MARGIN, y, size, font: bold, color: ORANGE_DARK });
      page.drawText(lines[0], { x: MARGIN + indent, y, size, font: regular, color: DARK });
      y -= lineHeight;
      for (let i = 1; i < lines.length; i += 1) {
        checkPageBreak(lineHeight);
        page.drawText(lines[i], { x: MARGIN + indent, y, size, font: regular, color: DARK });
        y -= lineHeight;
      }
    });
  }

  // ---- Page 1: Cover ----
  page.drawRectangle({ x: 0, y: PAGE_H - 150, width: PAGE_W, height: 150, color: ORANGE });
  page.drawText(COMPANY_NAME, { x: MARGIN, y: PAGE_H - 65, size: 24, font: bold, color: WHITE });
  page.drawText(COMPANY_WEBSITE, { x: MARGIN, y: PAGE_H - 88, size: 11, font: regular, color: WHITE });
  page.drawText(`Udyam Reg. No: ${UDYAM_REG_NO}`, { x: MARGIN, y: PAGE_H - 105, size: 9.5, font: regular, color: WHITE });
  const badge = 'PROJECT PROPOSAL & QUOTATION';
  page.drawText(badge, { x: MARGIN, y: PAGE_H - 128, size: 12, font: semibold, color: WHITE });
  y = PAGE_H - 150 - 50;

  page.drawText(docTitle, { x: MARGIN, y, size: 20, font: bold, color: DARK });
  y -= 30;

  const metaLines = [
    docNumber ? `Quotation No: ${docNumber}` : null,
    `Date: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}`,
    `Prepared for: ${clientName || 'N/A'}${companyName ? ` (${companyName})` : ''}`,
    budget ? `Stated budget: ${budget}` : null,
  ].filter(Boolean);
  for (const line of metaLines) {
    page.drawText(line, { x: MARGIN, y, size: 11, font: regular, color: GRAY });
    y -= 18;
  }
  y -= 16;

  drawParagraph(
    `Thank you for considering ${COMPANY_NAME} for your project. This document sets out our understanding of your ` +
      `requirement, the services we recommend, and a detailed, transparent quotation in Indian Rupees (INR) — so you ` +
      `know exactly what is included before you decide.`,
    { size: 11, lineHeight: 17 }
  );
  drawFooter();

  // ---- Understanding Your Requirement ----
  if (requirementNarrative) {
    drawSectionHeading('Understanding Your Requirement');
    drawParagraph(requirementNarrative, { size: 10.5, lineHeight: 16 });
  }

  // ---- Your Recommended Plan (budget fit) — the AI generator
  // (quotationGenerator.service.js) fits or explicitly scopes down the
  // plan against the lead's stated budget; this section is where that
  // reasoning is shown to the client, not buried in the pricing table.
  if (budgetNote) {
    drawSectionHeading('Your Recommended Plan');
    drawBadge(BUDGET_FIT_LABELS[budgetFit] || BUDGET_FIT_LABELS.budget_unclear);
    drawParagraph(budgetNote, { size: 10.5, lineHeight: 16 });
  }

  // ---- Recommended Services & Scope of Work ----
  drawSectionHeading('Recommended Services & Scope of Work');
  for (const item of items) {
    checkPageBreak(40);
    page.drawText(String(item.description).split(' — ')[0].split('\n')[0].slice(0, 90), {
      x: MARGIN,
      y,
      size: 12,
      font: semibold,
      color: ORANGE_DARK,
    });
    y -= 18;
    if (item.scopeDetail) {
      drawParagraph(item.scopeDetail, { size: 9.5, color: GRAY, lineHeight: 14 });
    }
    y -= 8;
  }

  // ---- What's Included ----
  if (Array.isArray(deliverables) && deliverables.length > 0) {
    drawSectionHeading("What's Included");
    drawBulletList(deliverables, { size: 10, lineHeight: 15 });
    y -= 6;
  }

  // ---- Estimated Timeline ----
  if (projectTimeline) {
    drawSectionHeading('Estimated Timeline');
    drawParagraph(projectTimeline, { size: 10.5, lineHeight: 16 });
  }

  // ---- Our Process ----
  drawSectionHeading('Our Process');
  drawNumberedList(
    [
      'Discovery & Requirement Sign-off — We confirm the final scope with you and collect any content, assets, or access needed to begin.',
      'Design — Wireframes or mockups are shared for your review before development starts.',
      'Development — We build against the approved design and scope.',
      'Review & Revisions — You review the work; up to 2 rounds of revisions per deliverable are included.',
      'Launch & Handover — Final testing, go-live, and complete handover of files and access.',
    ],
    { size: 10, lineHeight: 15 }
  );

  // ---- Investment Summary (pricing table) ----
  drawSectionHeading('Investment Summary');

  // Column widths sized from actual measured glyph widths (see the
  // migration/build notes) so a realistic large amount like
  // "₹12,34,567.00" (~63pt at size 9.5) never clips against the page
  // edge — price/total each get ~90-95pt of room, not a guess.
  const cols = { desc: MARGIN, qty: MARGIN + 275, price: MARGIN + 310, total: MARGIN + 400 };
  function drawTableHeader() {
    page.drawRectangle({ x: MARGIN, y: y - 6, width: CONTENT_W, height: 22, color: ORANGE_TINT });
    page.drawText('Description', { x: cols.desc + 6, y, size: 9.5, font: semibold, color: DARK });
    page.drawText('Qty', { x: cols.qty, y, size: 9.5, font: semibold, color: DARK });
    page.drawText('Price', { x: cols.price, y, size: 9.5, font: semibold, color: DARK });
    page.drawText('Total', { x: cols.total, y, size: 9.5, font: semibold, color: DARK });
    y -= 24;
  }
  drawTableHeader();

  for (const item of items) {
    if (checkPageBreak(22)) drawTableHeader();
    const lineTotal = Number(item.quantity) * Number(item.unitPrice);
    const descLines = wrapText(item.description, regular, 9.5, cols.qty - cols.desc - 12);
    const rowLines = Math.max(1, descLines.length);
    if (checkPageBreak(rowLines * 13 + 8)) drawTableHeader();
    let rowY = y;
    for (const line of descLines) {
      page.drawText(line, { x: cols.desc + 6, y: rowY, size: 9.5, font: regular, color: DARK });
      rowY -= 13;
    }
    page.drawText(String(item.quantity), { x: cols.qty, y, size: 9.5, font: regular, color: DARK });
    drawMoney(formatAmount(item.unitPrice), cols.price, y, { size: 9.5 });
    drawMoney(formatAmount(lineTotal), cols.total, y, { size: 9.5 });
    y -= rowLines * 13 + 8;
    page.drawLine({ start: { x: MARGIN, y: y + 4 }, end: { x: PAGE_W - MARGIN, y: y + 4 }, thickness: 0.4, color: LIGHT_GRAY });
  }

  checkPageBreak(90);
  y -= 10;
  const totalsLabelX = cols.price;
  // GST is workspace-toggleable (Settings > GST) — when it's off,
  // taxRate/taxAmount are both 0 and subtotal === total, so showing a
  // "Subtotal" and a "Tax (0%)" row identical to the Total below would
  // just be noise; skip straight to Total in that case (unless a
  // discount also applies, which still needs Subtotal shown to make
  // sense of it).
  const gstApplied = Number(taxRate) > 0;
  const discountApplied = Number(discountPercent) > 0;
  const discountAmount = discountApplied ? Math.round(Number(subtotal) * (Number(discountPercent) / 100) * 100) / 100 : 0;
  if (gstApplied || discountApplied) {
    page.drawText('Subtotal', { x: totalsLabelX, y, size: 10, font: regular, color: GRAY });
    drawMoney(formatAmount(subtotal), cols.total, y, { size: 10 });
    y -= 18;
  }
  if (discountApplied) {
    page.drawText(`Discount (${discountPercent}%)`, { x: totalsLabelX, y, size: 10, font: regular, color: GRAY });
    drawMoney(`-${formatAmount(discountAmount)}`, cols.total, y, { size: 10 });
    y -= 18;
  }
  if (gstApplied) {
    page.drawText(`Tax (${taxRate}%)`, { x: totalsLabelX, y, size: 10, font: regular, color: GRAY });
    drawMoney(formatAmount(taxAmount), cols.total, y, { size: 10 });
    y -= 22;
  }
  page.drawRectangle({ x: totalsLabelX - 10, y: y - 6, width: PAGE_W - MARGIN - (totalsLabelX - 10), height: 26, color: ORANGE_TINT });
  // "Total" not "Total Investment" — measured at size 12 bold, the
  // longer label ran 105pt into a 90pt-wide gap before the amount
  // column and visibly overlapped it; "Total" (matches Subtotal/Tax's
  // own short-label convention) fits with room to spare.
  page.drawText('Total', { x: totalsLabelX, y, size: 12, font: bold, color: DARK });
  drawMoney(formatAmount(total), cols.total, y, { size: 12, bold: true });
  y -= 28;

  // ---- Payment Schedule — real figures derived from the same trusted
  // item prices as the table above (never re-derived from anything the
  // AI emitted). One-time items get a 50/50 advance/balance split;
  // monthly retainer items are billed separately per month, so they're
  // excluded from that split and shown as their own per-month rows —
  // otherwise a plan mixing a one-time build with a 3-month retainer
  // would double-count the retainer into one lump "advance".
  {
    // Same discount % the Investment Summary above already applied to the
    // grand total gets applied here too, uniformly across one-time and
    // monthly figures — otherwise a negotiated-down quotation's advance/
    // balance/per-month numbers wouldn't actually add back up to the
    // discounted Total shown just above them.
    const discountFactor = discountApplied ? 1 - Number(discountPercent) / 100 : 1;
    const monthlyItems = items.filter((item) => /monthly/i.test(item.description));
    const oneTimeItems = items.filter((item) => !/monthly/i.test(item.description));
    const oneTimeSubtotal = oneTimeItems.reduce((s, item) => s + Number(item.quantity) * Number(item.unitPrice), 0) * discountFactor;
    const oneTimeTotal = Math.round(oneTimeSubtotal * (1 + Number(taxRate) / 100) * 100) / 100;

    drawSectionHeading('Payment Schedule');
    if (oneTimeTotal > 0) {
      const advance = Math.round((oneTimeTotal / 2) * 100) / 100;
      const balance = Math.round((oneTimeTotal - advance) * 100) / 100;
      checkPageBreak(24);
      page.drawText('Advance — due to begin work', { x: MARGIN, y, size: 10, font: regular, color: DARK });
      drawMoney(formatAmount(advance), cols.total, y, { size: 10, bold: true });
      y -= 20;
      page.drawText('Balance — due before final delivery/handover', { x: MARGIN, y, size: 10, font: regular, color: DARK });
      drawMoney(formatAmount(balance), cols.total, y, { size: 10, bold: true });
      y -= 20;
    }
    if (monthlyItems.length > 0) {
      checkPageBreak(18);
      page.drawText('Monthly/retainer services — billed separately, in advance, each month:', {
        x: MARGIN,
        y,
        size: 9.5,
        font: regular,
        color: GRAY,
      });
      y -= 17;
      for (const item of monthlyItems) {
        const perMonth = Math.round(Number(item.unitPrice) * discountFactor * (1 + Number(taxRate) / 100) * 100) / 100;
        const label = String(item.description).replace(/\s*\(Monthly x\d+\)/i, '');
        checkPageBreak(15);
        const [firstLine] = wrapText(label, regular, 9.5, cols.total - MARGIN - 90);
        page.drawText(firstLine, { x: MARGIN, y, size: 9.5, font: regular, color: DARK });
        drawMoney(`${formatAmount(perMonth)}/mo`, cols.total, y, { size: 9.5 });
        y -= 15;
      }
    }
    y -= 8;
  }

  if (notes) {
    drawSectionHeading('Additional Notes');
    drawParagraph(notes, { size: 10, lineHeight: 15 });
  }

  // ---- Terms & Conditions ----
  drawSectionHeading('Terms & Conditions');
  drawBulletList(
    [
      'Payment Terms: 50% advance to begin work, remaining 50% due before final delivery/handover. Monthly retainer services are billed in advance for each month.',
      'Timeline: The timeline quoted above begins after advance payment and final requirement sign-off. Delays in sharing content, feedback, or approvals may extend delivery accordingly.',
      'Revisions: Includes up to 2 rounds of revisions per deliverable. Additional revisions beyond this are quoted separately.',
      'Ownership & Handover: Full ownership of final deliverables (source files, designs, code) transfers to you upon receipt of full payment.',
      'Support: Includes 15 days of free post-launch support for bug fixes. Ongoing support/maintenance beyond this is available under a separate plan.',
      'Scope: This quotation covers only the services listed above. Any additional work outside this scope will be discussed and quoted separately before starting.',
      'Validity: This quotation is valid for 30 days from the date of issue.',
    ],
    { size: 10, lineHeight: 15 }
  );
  y -= 10;

  drawSectionHeading('Next Steps');
  drawParagraph(
    contactPhone
      ? `To proceed or ask questions, simply reply on this WhatsApp conversation (${contactPhone}) — we're happy to walk through any part of this quotation with you.`
      : `To proceed or ask questions, reply on WhatsApp or reach us at ${COMPANY_WEBSITE} — we're happy to walk through any part of this quotation with you.`,
    { size: 10, lineHeight: 16 }
  );
  // Lighter inline sub-heading, not a full drawSectionHeading — this
  // closing blurb is minor enough that giving it the same full-weight
  // heading (accent bar + 50pt reservation) as real proposal sections
  // was what pushed it onto its own near-empty trailing page.
  y -= 16;
  checkPageBreak(20);
  page.drawText(`About ${COMPANY_NAME}`, { x: MARGIN, y, size: 11, font: semibold, color: ORANGE_DARK });
  y -= 20;
  drawParagraph(
    `${COMPANY_NAME} builds AI & Data solutions, websites, apps, ecommerce platforms, and runs digital marketing and ` +
      `creative services for growing businesses. Learn more at ${COMPANY_WEBSITE}.`,
    { size: 9.5, color: GRAY, lineHeight: 14 }
  );

  // ---- Authorization to Proceed — standard closing block for a formal
  // proposal document; also gives the client a WhatsApp-native way to
  // approve without needing to print/sign anything.
  y -= 26;
  drawSectionHeading('Authorization to Proceed');
  drawParagraph(
    `Replying "Approved" on this WhatsApp conversation, or signing and returning this document, authorizes ` +
      `${COMPANY_NAME} to begin work as per the scope, timeline, and terms outlined above.`,
    { size: 10, lineHeight: 16 }
  );
  y -= 24;
  checkPageBreak(70);
  page.drawText('Client Name & Signature: ______________________________', { x: MARGIN, y, size: 10.5, font: regular, color: DARK });
  y -= 34;
  page.drawText('Date: ______________________________', { x: MARGIN, y, size: 10.5, font: regular, color: DARK });

  return Buffer.from(await pdfDoc.save());
}

/**
 * Renders a payment receipt using the same orange/white, Poppins-typeset
 * branding as renderQuotationPdf above — previously receipts fell back to
 * documents.service.js's older plain black-and-white renderPdf(), the
 * only document type in the app still using it, so the client's very
 * last touchpoint (proof of payment) looked visually unrelated to the
 * quotation they'd just paid. Deliberately single-page: unlike a
 * proposal, a receipt is a short confirmation, not a multi-section report.
 */
export async function renderReceiptPdf({
  receiptNumber,
  invoiceNumber,
  clientName,
  companyName,
  items,
  subtotal,
  taxRate,
  taxAmount,
  total,
  paymentMethod,
  transactionId,
  paidDate,
  contactPhone,
}) {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  const fontBytes = loadFonts();
  const [regular, semibold, bold, rupeeRegular, rupeeBold] = await Promise.all([
    pdfDoc.embedFont(fontBytes.regular),
    pdfDoc.embedFont(fontBytes.semibold),
    pdfDoc.embedFont(fontBytes.bold),
    pdfDoc.embedFont(fontBytes.rupeeRegular),
    pdfDoc.embedFont(fontBytes.rupeeBold),
  ]);

  const page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H;

  function drawFooter() {
    const footerY = 34;
    page.drawLine({ start: { x: MARGIN, y: footerY + 14 }, end: { x: PAGE_W - MARGIN, y: footerY + 14 }, thickness: 0.5, color: LIGHT_GRAY });
    page.drawText(`${COMPANY_NAME} — ${COMPANY_WEBSITE}`, { x: MARGIN, y: footerY, size: 8, font: regular, color: GRAY });
    const pageLabel = 'Page 1';
    const w = regular.widthOfTextAtSize(pageLabel, 8);
    page.drawText(pageLabel, { x: PAGE_W - MARGIN - w, y: footerY, size: 8, font: regular, color: GRAY });
  }

  function drawMoney(amountText, x, drawY, { size = 11, bold: isBold = false } = {}) {
    const rupeeFont = isBold ? rupeeBold : rupeeRegular;
    const numberFont = isBold ? bold : regular;
    page.drawText('₹', { x, y: drawY, size, font: rupeeFont, color: DARK });
    const rupeeW = rupeeFont.widthOfTextAtSize('₹', size);
    page.drawText(amountText, { x: x + rupeeW + 2, y: drawY, size, font: numberFont, color: DARK });
    return rupeeW + 2 + numberFont.widthOfTextAtSize(amountText, size);
  }

  function drawParagraph(text, { size = 10, font = regular, color = DARK, maxWidth = CONTENT_W, lineHeight = 15, x = MARGIN } = {}) {
    const lines = wrapText(text, font, size, maxWidth);
    for (const line of lines) {
      page.drawText(line, { x, y, size, font, color });
      y -= lineHeight;
    }
  }

  function drawSectionHeading(title) {
    y -= 8;
    page.drawRectangle({ x: MARGIN, y: y - 4, width: 4, height: 20, color: ORANGE });
    page.drawText(title, { x: MARGIN + 14, y, size: 15, font: bold, color: DARK });
    y -= 30;
  }

  // ---- Header banner ----
  page.drawRectangle({ x: 0, y: PAGE_H - 150, width: PAGE_W, height: 150, color: ORANGE });
  page.drawText(COMPANY_NAME, { x: MARGIN, y: PAGE_H - 65, size: 24, font: bold, color: WHITE });
  page.drawText(COMPANY_WEBSITE, { x: MARGIN, y: PAGE_H - 88, size: 11, font: regular, color: WHITE });
  page.drawText(`Udyam Reg. No: ${UDYAM_REG_NO}`, { x: MARGIN, y: PAGE_H - 105, size: 9.5, font: regular, color: WHITE });
  page.drawText('PAYMENT RECEIPT', { x: MARGIN, y: PAGE_H - 128, size: 12, font: semibold, color: WHITE });
  y = PAGE_H - 150 - 50;

  page.drawText('Payment Receipt', { x: MARGIN, y, size: 20, font: bold, color: DARK });
  y -= 30;

  const metaLines = [
    `Receipt No: ${receiptNumber}`,
    invoiceNumber ? `Invoice No: ${invoiceNumber}` : null,
    `Date: ${(paidDate ? new Date(paidDate) : new Date()).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })}`,
    `Received from: ${clientName || 'N/A'}${companyName ? ` (${companyName})` : ''}`,
  ].filter(Boolean);
  for (const line of metaLines) {
    page.drawText(line, { x: MARGIN, y, size: 11, font: regular, color: GRAY });
    y -= 18;
  }
  y -= 12;

  drawParagraph(
    `Thank you for your payment. This receipt confirms the amount below has been received in full by ${COMPANY_NAME}.`,
    { size: 11, lineHeight: 17 }
  );
  drawFooter();

  // ---- Items table ----
  drawSectionHeading('Payment Summary');
  const cols = { desc: MARGIN, qty: MARGIN + 275, price: MARGIN + 310, total: MARGIN + 400 };
  page.drawRectangle({ x: MARGIN, y: y - 6, width: CONTENT_W, height: 22, color: ORANGE_TINT });
  page.drawText('Description', { x: cols.desc + 6, y, size: 9.5, font: semibold, color: DARK });
  page.drawText('Qty', { x: cols.qty, y, size: 9.5, font: semibold, color: DARK });
  page.drawText('Price', { x: cols.price, y, size: 9.5, font: semibold, color: DARK });
  page.drawText('Total', { x: cols.total, y, size: 9.5, font: semibold, color: DARK });
  y -= 24;

  for (const item of items || []) {
    const lineTotal = Number(item.quantity) * Number(item.unitPrice);
    const descLines = wrapText(item.description, regular, 9.5, cols.qty - cols.desc - 12);
    const rowLines = Math.max(1, descLines.length);
    let rowY = y;
    for (const line of descLines) {
      page.drawText(line, { x: cols.desc + 6, y: rowY, size: 9.5, font: regular, color: DARK });
      rowY -= 13;
    }
    page.drawText(String(item.quantity), { x: cols.qty, y, size: 9.5, font: regular, color: DARK });
    drawMoney(formatAmount(item.unitPrice), cols.price, y, { size: 9.5 });
    drawMoney(formatAmount(lineTotal), cols.total, y, { size: 9.5 });
    y -= rowLines * 13 + 8;
    page.drawLine({ start: { x: MARGIN, y: y + 4 }, end: { x: PAGE_W - MARGIN, y: y + 4 }, thickness: 0.4, color: LIGHT_GRAY });
  }

  y -= 10;
  const totalsLabelX = cols.price;
  const gstApplied = Number(taxRate) > 0;
  if (gstApplied) {
    page.drawText('Subtotal', { x: totalsLabelX, y, size: 10, font: regular, color: GRAY });
    drawMoney(formatAmount(subtotal), cols.total, y, { size: 10 });
    y -= 18;
    page.drawText(`Tax (${taxRate}%)`, { x: totalsLabelX, y, size: 10, font: regular, color: GRAY });
    drawMoney(formatAmount(taxAmount), cols.total, y, { size: 10 });
    y -= 22;
  }
  page.drawRectangle({ x: totalsLabelX - 10, y: y - 6, width: PAGE_W - MARGIN - (totalsLabelX - 10), height: 26, color: ORANGE_TINT });
  page.drawText('Amount Paid', { x: totalsLabelX, y, size: 12, font: bold, color: DARK });
  drawMoney(formatAmount(total), cols.total, y, { size: 12, bold: true });
  y -= 40;

  // ---- Payment details ----
  if (paymentMethod || transactionId) {
    drawSectionHeading('Payment Details');
    if (paymentMethod) {
      page.drawText(`Payment method: ${paymentMethod}`, { x: MARGIN, y, size: 10, font: regular, color: DARK });
      y -= 18;
    }
    if (transactionId) {
      page.drawText(`Transaction ID: ${transactionId}`, { x: MARGIN, y, size: 10, font: regular, color: DARK });
      y -= 18;
    }
    y -= 10;
  }

  drawSectionHeading('Thank You');
  drawParagraph(
    contactPhone
      ? `We appreciate your business. For any questions about this receipt, reply on this WhatsApp conversation (${contactPhone}) or reach us at ${COMPANY_WEBSITE}.`
      : `We appreciate your business. For any questions about this receipt, reach us at ${COMPANY_WEBSITE}.`,
    { size: 10.5, lineHeight: 16 }
  );

  return Buffer.from(await pdfDoc.save());
}
