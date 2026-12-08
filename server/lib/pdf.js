'use strict';
/**
 * PDF report engine. Uses pdfkit with an embedded Amiri font so Arabic text renders
 * with real glyphs, Arabic letter joining (presentation forms) and RTL ordering.
 */
const path = require('node:path');
const PDFDocument = require('pdfkit');
const Reshaper = require('arabic-persian-reshaper');

const FONT_DIR = path.join(__dirname, '..', 'assets');
const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LTR_TOKEN = /[A-Za-z0-9@._:/+\-%#()[\]]+/g;

const NAVY = '#0b1f3a';
const BLUE = '#2563eb';
const GREY = '#5b6b80';
const LINE = '#dfe5ee';
const ACCENT = { approved: '#15803d', submitted: '#1d4ed8', revision_required: '#b45309', rejected: '#b91c1c' };

function hasArabic(value) {
  return ARABIC_RE.test(String(value || ''));
}

function reverseChars(value) {
  return Array.from(value).reverse().join('');
}

/** Visual-order string for RTL drawing (shaped presentation forms + bidi reordering). */
function shapeRtl(value) {
  const text = String(value ?? '');
  if (!hasArabic(text)) return text;
  const shaped = Reshaper.ArabicShaper.convertArabic(text);
  const tokens = shaped.match(/[A-Za-z0-9@._:/+\-%#()[\]]+|[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]+|\s+|[^\s]/g) || [];
  return tokens
    .reverse()
    .map((token) => (LTR_TOKEN.test(token) && !hasArabic(token) ? token : reverseChars(token)))
    .join('');
}

function fontFor(doc, value, bold = false) {
  if (hasArabic(value)) return bold ? 'ArabicBold' : 'Arabic';
  return bold ? 'Helvetica-Bold' : 'Helvetica';
}

function text(doc, value, x, y, options = {}) {
  const { size = 10, bold = false, color = NAVY, width = 400, align = 'left' } = options;
  const raw = String(value ?? '');
  doc
    .font(fontFor(doc, raw, bold))
    .fontSize(size)
    .fillColor(color)
    .text(hasArabic(raw) ? shapeRtl(raw) : raw, x, y, { width, align: hasArabic(raw) ? 'left' : align, lineBreak: false, ellipsis: true });
}

function newDoc() {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 46, bottom: 46, left: 44, right: 44 }, bufferPages: true });
  doc.registerFont('Arabic', path.join(FONT_DIR, 'Amiri-Regular.ttf'));
  doc.registerFont('ArabicBold', path.join(FONT_DIR, 'Amiri-Bold.ttf'));
  return doc;
}

function header(doc, { title, subtitle, projectName, generatedAt, meta = [] }) {
  const { width } = doc.page;
  doc.rect(0, 0, width, 104).fill(NAVY);
  doc.rect(0, 104, width, 3).fill(BLUE);
  doc.font('Helvetica-Bold').fontSize(19).fillColor('#ffffff').text('CAPSTONE HUB', 44, 30, { lineBreak: false });
  doc.font('Helvetica').fontSize(9).fillColor('#9fb4d0').text('Project Management Platform', 44, 55, { lineBreak: false });
  text(doc, title, 44, 70, { size: 13, bold: true, color: '#ffffff', width: width - 88 });
  text(doc, projectName, width - 344, 30, { size: 10, color: '#c7d6ea', width: 300, align: 'right' });
  text(doc, subtitle, width - 344, 46, { size: 9, color: '#9fb4d0', width: 300, align: 'right' });
  text(doc, generatedAt, width - 344, 62, { size: 9, color: '#9fb4d0', width: 300, align: 'right' });

  let y = 122;
  meta.filter(Boolean).forEach((entry) => {
    text(doc, `${entry.label}: ${entry.value}`, 44, y, { size: 10, color: GREY, width: width - 88 });
    y += 15;
  });
  return y + 6;
}

function drawTable(doc, { columns, rows, startY, emptyMessage = 'No records.' }) {
  const { width, height } = doc.page;
  const left = 44;
  const bottom = height - 60;
  let y = startY;

  const drawHead = () => {
    doc.rect(left, y, width - 88, 22).fill('#eef2f8');
    let x = left + 6;
    columns.forEach((col) => {
      text(doc, col.label, x, y + 6, { size: 8.5, bold: true, color: NAVY, width: col.width - 8 });
      x += col.width;
    });
    y += 22;
  };

  drawHead();

  if (!rows.length) {
    text(doc, emptyMessage, left + 6, y + 8, { size: 9.5, color: GREY, width: width - 100 });
    return y + 26;
  }

  rows.forEach((row) => {
    const cellValues = columns.map((col) => String(row[col.key] ?? '—'));
    const lineCounts = columns.map((col, i) => {
      const font = fontFor(doc, cellValues[i], false);
      doc.font(font).fontSize(9);
      return doc.heightOfString(cellValues[i], { width: col.width - 8, align: 'left' });
    });
    const rowHeight = Math.max(20, Math.min(48, Math.max(...lineCounts) + 9));

    if (y + rowHeight > bottom) {
      doc.addPage();
      y = 60;
      drawHead();
    }

    let x = left + 6;
    columns.forEach((col, i) => {
      const value = cellValues[i];
      const color = ACCENT[value] || NAVY;
      doc.font(fontFor(doc, value, false)).fontSize(9).fillColor(color);
      doc.text(hasArabic(value) ? shapeRtl(value) : value, x, y + 5, {
        width: col.width - 8,
        height: rowHeight - 6,
        ellipsis: true,
        align: 'left',
      });
      x += col.width;
    });
    y += rowHeight;
    doc.moveTo(left, y).lineTo(width - 44, y).lineWidth(0.5).strokeColor(LINE).stroke();
  });

  return y + 10;
}

function summaryBox(doc, items, startY) {
  const { width } = doc.page;
  const boxWidth = (width - 88 - 10 * (items.length - 1)) / Math.max(1, items.length);
  let x = 44;
  items.forEach((item) => {
    doc.roundedRect(x, startY, boxWidth, 48, 6).fillAndStroke('#f5f8fc', LINE);
    text(doc, item.label, x + 10, startY + 9, { size: 8.5, color: GREY, width: boxWidth - 20 });
    text(doc, String(item.value), x + 10, startY + 24, { size: 15, bold: true, color: NAVY, width: boxWidth - 20 });
    x += boxWidth + 10;
  });
  return startY + 62;
}

function sectionTitle(doc, label, y) {
  text(doc, label, 44, y, { size: 11.5, bold: true, color: BLUE, width: 400 });
  return y + 18;
}

function footers(doc, label) {
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const { width, height } = doc.page;
    doc.moveTo(44, height - 42).lineTo(width - 44, height - 42).lineWidth(0.5).strokeColor(LINE).stroke();
    doc.font('Helvetica').fontSize(8).fillColor(GREY).text(`CAPSTONE HUB · ${label}`, 44, height - 34, { lineBreak: false });
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(GREY)
      .text(`Page ${i + 1} of ${range.count}`, width - 120, height - 34, { width: 76, align: 'right', lineBreak: false });
  }
}

/**
 * Renders a report to the response stream.
 * spec: { title, subtitle, projectName, fileName, meta, summary, tables:[{heading, columns, rows}], note }
 */
function renderReport(res, spec) {
  const doc = newDoc();
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${(spec.fileName || 'capstone-hub-report').replace(/[^\w.\-]/g, '_')}.pdf"`
  );
  res.setHeader('Cache-Control', 'private, no-store');
  doc.pipe(res);

  const generatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  let y = header(doc, {
    title: spec.title,
    subtitle: spec.subtitle,
    projectName: spec.projectName,
    generatedAt,
    meta: spec.meta || [],
  });

  if (spec.summary && spec.summary.length) y = summaryBox(doc, spec.summary, y);

  (spec.tables || []).forEach((table) => {
    if (y > doc.page.height - 140) {
      doc.addPage();
      y = 60;
    }
    y = sectionTitle(doc, table.heading, y);
    y = drawTable(doc, { columns: table.columns, rows: table.rows, startY: y, emptyMessage: table.emptyMessage });
    y += 10;
  });

  if (spec.note) {
    if (y > doc.page.height - 100) {
      doc.addPage();
      y = 60;
    }
    text(doc, spec.note, 44, y, { size: 8.5, color: GREY, width: doc.page.width - 88 });
  }

  footers(doc, spec.title);
  doc.end();
}

module.exports = { renderReport, shapeRtl, hasArabic };
