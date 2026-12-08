'use strict';
/**
 * Chapter document analysis.
 *
 * Extracts readable text from an uploaded PDF/DOCX/TXT and detects the real heading
 * structure that exists in the file. Nothing is invented: sections are only returned
 * when a heading-like line is actually found, and every detected section keeps its
 * source page reference. Task suggestions are explicitly labelled as generated.
 */
const path = require('node:path');
const { bad } = require('./validate');

const ARABIC_RANGE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const NUMBERED_HEADING = /^(\d{1,2}(?:[.\-]\d{1,3}){0,3})[.)\-:]?\s+(\S.{1,159})$/;
const WORD_HEADING = /^(chapter|section|part|appendix|unit|arabic)?\s*(chapter|section|part|appendix)\b/i;
const ARABIC_HEADING_WORD = /^(الفصل|الباب|المبحث|المطلب|القسم|الملحق)\b/;

function cleanLine(line) {
  return String(line || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function looksLikeHeading(line) {
  const text = cleanLine(line);
  if (text.length < 3 || text.length > 160) return null;
  if (/[.;,]$/.test(text) && !/\d$/.test(text)) return null;
  const numbered = text.match(NUMBERED_HEADING);
  if (numbered) {
    const title = cleanLine(numbered[2]);
    if (title.length < 3) return null;
    const first = title[0];
    const startsWell = /[A-Z\u0600-\u06FF]/.test(first);
    if (!startsWell) return null;
    // "2.1.1 Heading" -> level 3
    const level = numbered[1].split(/[.\-]/).filter(Boolean).length;
    return { section_number: numbered[1].replace(/-/g, '.'), title, level };
  }
  if (WORD_HEADING.test(text) || ARABIC_HEADING_WORD.test(text)) {
    if (text.split(' ').length > 14) return null;
    return { section_number: null, title: text.replace(/^chapter\s*/i, '').trim() || text, level: 1 };
  }
  return null;
}

async function extractPdf(buffer) {
  const { PDFParse } = require('pdf-parse');
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    const pages = [];
    if (Array.isArray(result.pages) && result.pages.length) {
      result.pages.forEach((page, index) => {
        pages.push({
          page: Number(page.pageNumber || page.num || index + 1),
          text: String(page.text || ''),
        });
      });
    } else {
      const text = String(result.text || '');
      const chunks = text.split(/\f/);
      chunks.forEach((chunk, index) => pages.push({ page: index + 1, text: chunk }));
    }
    return { pages, text: String(result.text || pages.map((p) => p.text).join('\n')) };
  } finally {
    if (typeof parser.destroy === 'function') {
      try {
        await parser.destroy();
      } catch (_) {
        /* ignore */
      }
    }
  }
}

async function extractDocx(buffer) {
  const mammoth = require('mammoth');
  const { value: html } = await mammoth.convertToHtml({ buffer });
  const plain = await mammoth.extractRawText({ buffer });
  const text = String(plain.value || '');
  const chunks = text.split(/\f/);
  const pages = chunks.map((chunk, index) => ({ page: index + 1, text: chunk }));

  const styledHeadings = [];
  const headingRe = /<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let match;
  while ((match = headingRe.exec(html))) {
    const level = Number(match[1]);
    const title = cleanLine(String(match[2]).replace(/<[^>]+>/g, ' '));
    if (title) styledHeadings.push({ title, level });
  }
  return { pages, text, styledHeadings };
}

async function extractText(buffer, fileName) {
  const ext = path.extname(String(fileName || '')).replace('.', '').toLowerCase();
  if (ext === 'pdf') return { kind: 'pdf', ...(await extractPdf(buffer)) };
  if (ext === 'docx') return { kind: 'docx', ...(await extractDocx(buffer)) };
  if (ext === 'txt') {
    const text = buffer.toString('utf8');
    return { kind: 'txt', pages: [{ page: 1, text }], text };
  }
  if (ext === 'doc') {
    bad('Legacy .doc files cannot be parsed reliably. Save the chapter as .docx or PDF and upload again.');
  }
  bad('Chapter analysis supports PDF, DOCX and TXT documents.');
  return null;
}

function detectSections(extraction) {
  const found = [];
  const seen = new Set();

  if (Array.isArray(extraction.styledHeadings) && extraction.styledHeadings.length) {
    extraction.styledHeadings.forEach((heading) => {
      const key = `${heading.level}:${heading.title.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      found.push({
        section_number: null,
        title: heading.title,
        level: heading.level,
        page_reference: null,
        detection: 'document heading style',
      });
    });
  }

  (extraction.pages || []).forEach((page) => {
    const lines = String(page.text || '').split(/\r?\n/);
    lines.forEach((line) => {
      const heading = looksLikeHeading(line);
      if (!heading) return;
      const key = `${heading.level}:${heading.title.toLowerCase()}`;
      if (seen.has(key)) return;
      seen.add(key);
      found.push({
        section_number: heading.section_number,
        title: heading.title,
        level: heading.level,
        page_reference: String(page.page),
        detection: 'numbered heading',
      });
    });
  });

  return found.sort((a, b) => {
    const an = a.section_number ? a.section_number.split('.').map(Number) : [];
    const bn = b.section_number ? b.section_number.split('.').map(Number) : [];
    for (let i = 0; i < Math.max(an.length, bn.length); i += 1) {
      const av = an[i] ?? 0;
      const bv = bn[i] ?? 0;
      if (av !== bv) return av - bv;
    }
    return (Number(a.page_reference) || 0) - (Number(b.page_reference) || 0);
  });
}

const TRACK_RULES = [
  { track: 'Backend Developer', pattern: /(api|server|backend|database|endpoint|model|integration|auth)/i, focus: 'backend implementation' },
  { track: 'Frontend Developer', pattern: /(front|ui|interface|screen|component|web|responsive|dashboard)/i, focus: 'frontend implementation' },
  { track: 'UI/UX Designer', pattern: /(design|ux|usability|wireframe|prototype|persona|user experience|figma)/i, focus: 'design specification' },
  { track: 'Cyber Security', pattern: /(security|threat|vulnerab|encrypt|privacy|risk)/i, focus: 'security review' },
  { track: 'Pentester / Academic', pattern: /(test|penetration|attack|exploit|evaluation|methodology)/i, focus: 'testing and validation' },
  { track: 'Flutter Developer', pattern: /(mobile|flutter|app store|android|ios)/i, focus: 'mobile client work' },
];

/**
 * Deterministic task suggestions derived from real extracted sections.
 * `generated: true` marks them as suggestions that require manager approval.
 */
function suggestTasks(sections, { chapterNumber }) {
  return sections.map((section, index) => {
    const haystack = `${section.title} ${section.description || ''} ${section.content_notes || ''}`;
    const rule = TRACK_RULES.find((candidate) => candidate.pattern.test(haystack)) || TRACK_RULES[index % TRACK_RULES.length];
    const label = section.section_number ? `Section ${section.section_number}` : 'Section';
    return {
      generated: true,
      section_id: section.id || null,
      section_number: section.section_number || null,
      section_title: section.title,
      title: `${label}: ${section.title}`.slice(0, 180),
      description:
        `Draft and document "${section.title}" for Chapter ${chapterNumber}.` +
        (section.page_reference ? ` Source reference: page ${section.page_reference}.` : '') +
        ` Suggested focus: ${rule.focus}.`,
      track: rule.track,
      priority: index < 2 ? 'high' : 'medium',
    };
  });
}

module.exports = { extractText, detectSections, suggestTasks, looksLikeHeading };
