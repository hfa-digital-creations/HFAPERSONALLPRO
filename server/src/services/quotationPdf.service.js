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

  // ---- Page 1: Cover ----
  page.drawRectangle({ x: 0, y: PAGE_H - 150, width: PAGE_W, height: 150, color: ORANGE });
  page.drawText(COMPANY_NAME, { x: MARGIN, y: PAGE_H - 65, size: 24, font: bold, color: WHITE });
  page.drawText(COMPANY_WEBSITE, { x: MARGIN, y: PAGE_H - 88, size: 11, font: regular, color: WHITE });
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
    newPage();
    drawSectionHeading('Understanding Your Requirement');
    drawParagraph(requirementNarrative, { size: 10.5, lineHeight: 16 });
  }

  // ---- Recommended Services & Scope of Work ----
  newPage();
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

  // ---- Investment Summary (pricing table) ----
  newPage();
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
  page.drawText('Subtotal', { x: totalsLabelX, y, size: 10, font: regular, color: GRAY });
  drawMoney(formatAmount(subtotal), cols.total, y, { size: 10 });
  y -= 18;
  page.drawText(`Tax (${taxRate}%)`, { x: totalsLabelX, y, size: 10, font: regular, color: GRAY });
  drawMoney(formatAmount(taxAmount), cols.total, y, { size: 10 });
  y -= 22;
  page.drawRectangle({ x: totalsLabelX - 10, y: y - 6, width: PAGE_W - MARGIN - (totalsLabelX - 10), height: 26, color: ORANGE_TINT });
  // "Total" not "Total Investment" — measured at size 12 bold, the
  // longer label ran 105pt into a 90pt-wide gap before the amount
  // column and visibly overlapped it; "Total" (matches Subtotal/Tax's
  // own short-label convention) fits with room to spare.
  page.drawText('Total', { x: totalsLabelX, y, size: 12, font: bold, color: DARK });
  drawMoney(formatAmount(total), cols.total, y, { size: 12, bold: true });
  y -= 40;

  if (notes) {
    drawSectionHeading('Additional Notes');
    drawParagraph(notes, { size: 10, lineHeight: 15 });
  }

  // ---- Terms & Next Steps ----
  newPage();
  drawSectionHeading('Terms & Next Steps');
  drawParagraph(
    'This quotation is valid for 30 days from the date of issue. Pricing covers the scope described above; work ' +
      'outside this scope will be quoted separately before starting. A project timeline and payment schedule will be ' +
      'confirmed once you approve this quotation.',
    { size: 10, lineHeight: 16 }
  );
  y -= 10;
  drawParagraph(
    contactPhone
      ? `To proceed or ask questions, simply reply on this WhatsApp conversation (${contactPhone}) — we're happy to walk through any part of this quotation with you.`
      : `To proceed or ask questions, reply on WhatsApp or reach us at ${COMPANY_WEBSITE} — we're happy to walk through any part of this quotation with you.`,
    { size: 10, lineHeight: 16 }
  );
  y -= 20;
  drawSectionHeading(`About ${COMPANY_NAME}`);
  drawParagraph(
    `${COMPANY_NAME} builds AI & Data solutions, websites, apps, ecommerce platforms, and runs digital marketing and ` +
      `creative services for growing businesses. Learn more at ${COMPANY_WEBSITE}.`,
    { size: 10, lineHeight: 16 }
  );

  return Buffer.from(await pdfDoc.save());
}
