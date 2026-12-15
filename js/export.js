import { sectionKey } from './parse.js';
import { BULLET_RE, escapeHtml, stripBullet, wordCount } from './text.js';

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;

/** Document themes for the saved resume. Single column, so the text stays readable. */
export const RESUME_THEMES = [
  {
    id: 'classic',
    label: 'Classic',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 16,
    headingSize: 12,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '17202B',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '',
    bullet: '•',
    tight: false,
  },
  {
    id: 'editorial',
    label: 'Editorial',
    docxFont: 'Georgia',
    pdfBody: 'F3',
    pdfBold: 'F4',
    nameSize: 18,
    headingSize: 11,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '17202B',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: true,
    rule: '17202B',
    bullet: '•',
    tight: false,
  },
  {
    id: 'slate',
    label: 'Slate',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 18,
    headingSize: 12,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '0F6E68',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '0F6E68',
    bullet: '•',
    tight: false,
  },
  {
    id: 'compact',
    label: 'Compact',
    docxFont: 'Arial',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 14,
    headingSize: 11,
    bodySize: 10,
    nameColor: '17202B',
    headingColor: '17202B',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: false,
    rule: '',
    bullet: '•',
    tight: true,
  },
];

export function resumeThemes() {
  return RESUME_THEMES.map(({ id, label }) => ({ id, label }));
}

function themeById(id) {
  return RESUME_THEMES.find((theme) => theme.id === id) || RESUME_THEMES[0];
}

/** Turn the raised resume into blocks a document can lay out. */
export function resumeBlocks(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let named = false;
  let section = '';
  let mode = '';
  let listRun = false;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    if (!trimmed) {
      listRun = false;
      if (blocks.length && blocks.at(-1).kind !== 'gap') blocks.push({ kind: 'gap' });
      continue;
    }
    let next = '';
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].trim()) { next = lines[j].trim(); break; }
    }
    const key = sectionKey(trimmed, section, next);
    if (!named) {
      named = true;
      if (!key && !BULLET_RE.test(raw) && trimmed.length <= 80) {
        blocks.push({ kind: 'name', text: trimmed });
        continue;
      }
    }
    if (key) {
      section = key;
      mode = entryMode(key, trimmed);
      listRun = false;
      blocks.push({ kind: 'heading', text: trimmed.replace(/[:\-–—_=*#|]+$/g, '').trim() });
      continue;
    }
    const content = mode === 'credential' || mode === 'school' ? cleanBullet(trimmed) : trimmed;
    if ((mode === 'credential' || mode === 'school') && attachContinuation(content, blocks.at(-1))) continue;
    if (mode === 'credential' && !looksLikeCredential(content) && blocks.at(-1)?.kind === 'entry') {
      const prev = blocks.at(-1);
      prev.note = prev.note ? `${prev.note} ${content}` : content;
      continue;
    }
    const entry = parseEntry(content, mode);
    if (entry) {
      listRun = false;
      if (mode === 'credential' || mode === 'school') absorbPreviousInstitution(blocks, entry);
      blocks.push({ kind: 'entry', ...entry });
      continue;
    }
    if (isRoleLine(trimmed)) {
      listRun = false;
      blocks.push({ kind: 'body', text: trimmed });
      continue;
    }
    const marked = BULLET_RE.test(raw);
    const inWork = section === 'experience' || section === 'projects';
    const sentence = /[.!?]$/.test(trimmed);
    if (marked || (inWork && (sentence && wordCount(trimmed) >= 4 || (listRun && wordCount(trimmed) >= 6)))) {
      const text = cleanBullet(raw);
      if (text) {
        blocks.push({ kind: 'bullet', text, mark: listMark(raw) });
        if (inWork) listRun = true;
      }
      continue;
    }
    listRun = false;
    blocks.push({ kind: 'body', text: trimmed });
  }
  while (blocks.at(-1)?.kind === 'gap') blocks.pop();
  return blocks;
}

export function resumeFilename(text, ext) {
  const first = String(text).split('\n').map((line) => line.trim()).find(Boolean) || 'resume';
  const slug = first.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 50) || 'resume';
  return `${slug}-resume.${ext}`;
}

export function resumeToDocx(text, themeId = 'classic') {
  const xml = documentXml(resumeBlocks(text), themeById(themeId));
  const files = [
    { name: '[Content_Types].xml', data: encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: encode(RELS) },
    { name: 'word/document.xml', data: encode(xml) },
  ];
  return new Blob([zipStore(files)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export function resumeToPdf(text, themeId = 'classic') {
  return new Blob([pdfBytes(resumeBlocks(text), themeById(themeId))], { type: 'application/pdf' });
}

export function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

function documentXml(blocks, theme) {
  let inHeader = true;
  const paras = blocks.map((block) => {
    if (block.kind === 'heading') inHeader = false;
    if (block.kind === 'entry') return entryXml(theme, block);
    if (block.kind === 'gap') return '<w:p/>';
    const pt = block.kind === 'name' ? theme.nameSize : block.kind === 'heading' ? theme.headingSize : theme.bodySize;
    const before = block.kind === 'heading' ? (theme.tight ? 120 : 200) : 0;
    const after = block.kind === 'name' ? (theme.tight ? 40 : 80) : block.kind === 'heading' ? 60 : (theme.tight ? 20 : 40);
    const bold = block.kind === 'name' || block.kind === 'heading' ? '<w:b/>' : '';
    const color = block.kind === 'heading' ? theme.headingColor : block.kind === 'name' ? theme.nameColor : theme.bodyColor;
    const center = theme.centerHeader && inHeader;
    const jc = center ? '<w:jc w:val="center"/>' : '';
    const ind = block.kind === 'bullet' ? '<w:ind w:left="360" w:hanging="180"/>' : '';
    const border = block.kind === 'name' && theme.rule
      ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${theme.rule}"/></w:pBdr>`
      : '';
    const body = markedText(theme, block);
    return `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/>${jc}${ind}${border}</w:pPr><w:r><w:rPr>${bold}<w:color w:val="${color}"/><w:sz w:val="${pt * 2}"/><w:szCs w:val="${pt * 2}"/><w:rFonts w:ascii="${theme.docxFont}" w:hAnsi="${theme.docxFont}" w:cs="${theme.docxFont}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(body)}</w:t></w:r></w:p>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${paras}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="0" w:footer="0"/></w:sectPr></w:body>
</w:document>`;
}

function xmlEscape(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function runXml(theme, text, { bold = false, color, size }) {
  return `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/><w:rFonts w:ascii="${theme.docxFont}" w:hAnsi="${theme.docxFont}" w:cs="${theme.docxFont}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
}

function entryXml(theme, block) {
  const size = theme.bodySize;
  const before = theme.tight ? 80 : 140;
  const date = block.when
    ? `<w:r><w:tab/></w:r>${runXml(theme, block.when, { color: '5B6B7C', size })}`
    : '';
  const head = `<w:p><w:pPr><w:spacing w:before="${before}" w:after="0"/><w:tabs><w:tab w:val="right" w:pos="10800"/></w:tabs></w:pPr>${runXml(theme, block.title, { bold: true, color: theme.bodyColor, size })}${date}</w:p>`;
  const detail = [block.org, block.where].filter(Boolean).join(' · ');
  const after = theme.tight ? 20 : 40;
  const sub = detail
    ? `<w:p><w:pPr><w:spacing w:before="0" w:after="${block.note ? 0 : after}"/></w:pPr>${runXml(theme, detail, { color: '334155', size })}</w:p>`
    : '';
  const note = block.note
    ? `<w:p><w:pPr><w:spacing w:before="0" w:after="${after}"/></w:pPr>${runXml(theme, block.note, { color: '334155', size })}</w:p>`
    : '';
  return head + sub + note;
}

function pdfBytes(blocks, theme) {
  const pages = layoutPages(blocks, theme);
  const objects = [];
  const pageIds = [];
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>';
  objects[6] = '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>';
  let next = 7;
  for (const stream of pages) {
    const contentId = next++;
    const pageId = next++;
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> >>`;
    pageIds.push(pageId);
  }
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`;

  const chunks = [];
  let length = 0;
  const add = (text) => {
    const bytes = Uint8Array.from(text, (ch) => ch.charCodeAt(0) & 255);
    chunks.push(bytes);
    const at = length;
    length += bytes.length;
    return at;
  };
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const offsets = [0];
  for (let i = 1; i < objects.length; i++) {
    if (objects[i] == null) { offsets[i] = 0; continue; }
    offsets[i] = add(`${i} 0 obj\n${objects[i]}\nendobj\n`);
  }
  const xrefAt = length;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  add(xref);
  add(`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) { out.set(chunk, at); at += chunk.length; }
  return out;
}

export function resumePreviewHtml(text, themeId = 'classic') {
  const theme = themeById(themeId);
  const blocks = resumeBlocks(text);
  let header = '';
  let body = '';
  let inHeader = true;
  for (const block of blocks) {
    if (block.kind === 'heading') inHeader = false;
    const chunk = block.kind === 'gap'
      ? '<div class="sheet-gap"></div>'
      : block.kind === 'entry'
        ? entryHtml(block)
      : block.kind === 'bullet'
        ? `<p class="sheet-bullet"><span class="sheet-mark">${escapeHtml(block.mark || theme.bullet)}</span><span>${escapeHtml(block.text)}</span></p>`
        : `<p class="sheet-${block.kind}">${escapeHtml(displayText(theme, block))}</p>`;
    if (inHeader) header += chunk;
    else body += chunk;
  }
  const head = header ? `<div class="sheet-header">${header}</div>` : '';
  return `<div class="sheet sheet-${theme.id}">${head}${body}</div>`;
}

const ROLE_RE = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2}\b|\b(?:19|20)\d{2}\b.{0,24}\b(?:present|current|now|(?:19|20)\d{2})\b/i;

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const YEAR = '(?:19|20)\\d{2}';
const WHEN_RE = new RegExp(`(?:(?:issued|earned|completed|expires|expiry)\\s+)?(?:${MONTH}\\s+)?${YEAR}\\s*[\\u2013\\u2014-]\\s*(?:present|current|now|today|ongoing|(?:${MONTH}\\s+)?${YEAR})\\s*$|(?:(?:issued|earned|completed)\\s+)?(?:${MONTH}\\s+)?${YEAR}\\s*$`, 'i');
const DEGREE_RE = /\b(ph\.?\s?d\.?|doctorate|doctor of|master'?s|master of|m\.s\.|m\.sc|\bmsc\b|mba|bachelor'?s|bachelor of|b\.s\.|b\.sc|\bbsc\b|b\.a\.|b\.eng|associate'?s|associate of|high school|ged)(?![a-z])/i;
const ROLE_WORD = /\b(?:engineer|developer|designer|manager|director|analyst|consultant|intern|lead|architect|specialist|officer|founder|coordinator|scientist|researcher|administrator|assistant|president|head)\b/i;

function isRoleLine(text) {
  return ROLE_RE.test(text) && wordCount(text) <= 18 && !/[.!?]$/.test(text);
}

function entryMode(key, heading) {
  const label = heading.replace(/[:\-–—_=*#|]+$/g, '').trim();
  if (key === 'experience' || key === 'projects') return 'job';
  if (key === 'certifications') return 'credential';
  if (key === 'education' && /qualification/i.test(label)) return 'credential';
  if (key === 'education') return 'school';
  return '';
}

function parseEntry(line, mode) {
  const limit = mode === 'credential' || mode === 'school' ? 24 : 18;
  if (!mode || /[.!?]$/.test(line) || BULLET_RE.test(line) || wordCount(line) > limit) return null;
  const { when, rest } = takeWhen(line);
  if (!rest) return null;
  if (mode === 'job' && !when && !/\s+(?:at|@)\s+|\s*[|,]\s*|\s+[—–-]\s+/.test(rest)) return null;
  if (mode === 'school' && !when && !DEGREE_RE.test(rest)) return null;
  if (mode === 'credential' && !looksLikeCredential(line)) return null;
  const { title, org } = splitTitleOrg(rest, mode);
  if (!title) return null;
  const place = takePlace(org);
  return { title, org: place.org, where: place.where, when };
}

function takeWhen(line) {
  const wrapped = line.match(new RegExp(`\\s*\\((?:(?:issued|earned|completed)\\s+)?(?:${MONTH}\\s+)?${YEAR}\\)\\s*$`, 'i'));
  if (wrapped) {
    return {
      when: wrapped[0].replace(/[()]/g, '').replace(/^(?:issued|earned|completed)\s+/i, '').trim(),
      rest: line.slice(0, wrapped.index).replace(/[\s,|—–-]+$/g, '').trim(),
    };
  }
  const match = line.match(WHEN_RE);
  if (!match) return { when: '', rest: line.trim() };
  return {
    when: match[0].replace(/^(?:issued|earned|completed|expires|expiry)\s+/i, '').trim(),
    rest: line.slice(0, match.index).replace(/[\s,|—–-]+$/g, '').trim(),
  };
}

function looksLikeCredential(line) {
  if (DEGREE_RE.test(line) || /certified|certificate|licence|license|diploma/i.test(line)) return true;
  const { when, rest } = takeWhen(line);
  if (when && wordCount(rest || line) <= 14) return true;
  const parts = rest.split(/\s*\|\s*|\s*,\s*|\s+—\s+/).map((part) => part.trim()).filter(Boolean);
  if (parts.length < 2) return false;
  const issuer = parts.at(-1);
  if (wordCount(issuer) <= 5 && !/\b(and|or|with|for|via)\b/i.test(issuer) && /[A-Z]/.test(issuer)) return true;
  return !/[|,]/.test(rest) && wordCount(rest) <= 6 && !/\b(and|or)\b/i.test(rest);
}

function attachContinuation(line, prev) {
  if (!prev || prev.kind !== 'entry' || prev.org || /[.!?]/.test(line)) return false;
  if (DEGREE_RE.test(line) || /certified|certificate|licence|license|diploma/i.test(line)) return false;
  const { when, rest } = takeWhen(line);
  if (!rest) {
    if (when && !prev.when) { prev.when = when; return true; }
    return false;
  }
  const words = wordCount(rest);
  if (words > 12 || (!when && words < 2)) return false;
  prev.org = rest;
  if (when && !prev.when) prev.when = when;
  return true;
}

function absorbPreviousInstitution(blocks, entry) {
  const prev = blocks.at(-1);
  if (!prev || prev.kind !== 'entry' || prev.org || prev.when) return;
  const credential = DEGREE_RE.test(entry.title) || /certified|certificate|licence|license|diploma/i.test(entry.title);
  const prevIsCredential = DEGREE_RE.test(prev.title) || /certified|certificate|licence|license|diploma/i.test(prev.title);
  if (!credential || prevIsCredential) return;
  entry.org = [prev.title, entry.org].filter(Boolean).join(', ');
  blocks.pop();
}

function splitTitleOrg(rest, mode) {
  let parts;
  if (mode === 'credential' || mode === 'school') parts = rest.split(/\s*\|\s*|\s*,\s*|\s+—\s+/);
  else if (/\s+(?:at|@)\s+/.test(rest)) parts = rest.split(/\s+(?:at|@)\s+/);
  else if (/\s+[—–]\s+|\s+-\s+/.test(rest)) parts = rest.split(/\s+[—–]\s+|\s+-\s+/);
  else {
    const comma = rest.indexOf(',');
    parts = comma > 0 ? [rest.slice(0, comma), rest.slice(comma + 1)] : [rest];
  }
  parts = parts.map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return { title: '', org: '' };
  if (parts.length === 1) return { title: parts[0], org: '' };
  let title = parts.length > 2 ? parts.slice(0, -1).join(', ') : parts[0];
  let org = parts.length > 2 ? parts.at(-1) : parts.slice(1).join(', ');
  if (mode === 'job' && !ROLE_WORD.test(title) && ROLE_WORD.test(org)) {
    title = org;
    org = parts[0];
  }
  if ((mode === 'school' || mode === 'credential') && !DEGREE_RE.test(title)) {
    const degree = parts.find((part) => DEGREE_RE.test(part));
    if (degree) {
      title = degree;
      org = parts.filter((part) => part !== degree).join(', ');
    }
  }
  return { title, org };
}

function takePlace(org) {
  const match = String(org).match(/^(.*?),\s*([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*,\s*[A-Z]{2})\s*$/);
  if (!match || !match[1].trim()) return { org, where: '' };
  return { org: match[1].trim(), where: match[2].trim() };
}

function entryHtml(block) {
  const when = block.when ? `<p class="sheet-when">${escapeHtml(block.when)}</p>` : '';
  const detail = [block.org, block.where].filter(Boolean).join(' · ');
  const org = detail ? `<p class="sheet-org">${escapeHtml(detail)}</p>` : '';
  const note = block.note ? `<p class="sheet-note">${escapeHtml(block.note)}</p>` : '';
  return `<div class="sheet-entry"><div class="sheet-entry-head"><p class="sheet-role">${escapeHtml(block.title)}</p>${when}</div>${org}${note}</div>`;
}

function listMark(raw) {
  const numbered = String(raw).match(/^\s*(\d{1,2}[.)])\s+/);
  return numbered ? numbered[1] : '•';
}

function cleanBullet(raw) {
  let text = String(raw).trim();
  let prev = '';
  while (text && text !== prev) {
    prev = text;
    text = stripBullet(text).replace(/^[-*•·▪▸►–—]\s+/, '').trim();
  }
  return text;
}

function displayText(theme, block) {
  if (block.kind === 'heading' && theme.headingCase === 'upper') return block.text.toUpperCase();
  return block.text;
}

function markedText(theme, block) {
  const text = displayText(theme, block);
  return block.kind === 'bullet' ? `${block.mark || theme.bullet} ${text}` : text;
}

function layoutPages(blocks, theme) {
  const pages = [];
  let ops = [];
  let y = PAGE_H - MARGIN;
  let inHeader = true;
  const width = PAGE_W - MARGIN * 2;
  const flush = () => { if (ops.length) pages.push(ops.join('\n')); ops = []; y = PAGE_H - MARGIN; };
  const drawAt = (font, size, x, yPos, text, color) => {
    ops.push(`BT ${pdfColor(color)} rg /${font} ${size} Tf 1 0 0 1 ${x} ${yPos} Tm (${pdfEscape(text)}) Tj ET`);
  };
  const line = (font, size, x, text, color) => {
    const lead = Math.ceil(size * 1.35);
    if (y - lead < MARGIN) flush();
    y -= lead;
    drawAt(font, size, x, y, text, color);
  };
  const drawEntry = (block) => {
    const size = theme.bodySize;
    const lead = Math.ceil(size * 1.35);
    y -= theme.tight ? 4 : 8;
    const dateWidth = block.when ? textWidth(block.when, size) : 0;
    const titleMax = block.when ? Math.max(120, width - dateWidth - 16) : width;
    wrap(block.title, size, titleMax).forEach((row, i) => {
      if (y - lead < MARGIN) flush();
      y -= lead;
      drawAt(theme.pdfBold, size, MARGIN, y, row, theme.bodyColor);
      if (i === 0 && block.when) drawAt(theme.pdfBody, size, Math.round(PAGE_W - MARGIN - dateWidth), y, block.when, '5B6B7C');
    });
    const detail = [block.org, block.where].filter(Boolean).join(' · ');
    for (const row of detail ? wrap(detail, size, width) : []) {
      if (y - lead < MARGIN) flush();
      y -= lead;
      drawAt(theme.pdfBody, size, MARGIN, y, row, '334155');
    }
    for (const row of block.note ? wrap(block.note, size, width) : []) {
      if (y - lead < MARGIN) flush();
      y -= lead;
      drawAt(theme.pdfBody, size, MARGIN, y, row, '334155');
    }
  };
  for (const block of blocks) {
    if (block.kind === 'heading') inHeader = false;
    if (block.kind === 'gap') { y -= theme.tight ? 4 : 8; continue; }
    if (block.kind === 'entry') {
      drawEntry(block);
      continue;
    }
    const size = block.kind === 'name' ? theme.nameSize : block.kind === 'heading' ? theme.headingSize : theme.bodySize;
    const font = block.kind === 'name' || block.kind === 'heading' ? theme.pdfBold : theme.pdfBody;
    const color = block.kind === 'heading' ? theme.headingColor : block.kind === 'name' ? theme.nameColor : theme.bodyColor;
    const hang = block.kind === 'bullet' ? 14 : 0;
    const center = theme.centerHeader && inHeader;
    const wrapped = wrap(markedText(theme, block), size, width - hang);
    if (block.kind === 'heading') y -= theme.tight ? 3 : 6;
    wrapped.forEach((row, i) => {
      const rowWidth = textWidth(row, size);
      const x = center ? Math.max(MARGIN, (PAGE_W - rowWidth) / 2) : MARGIN + (i > 0 ? hang : 0);
      line(font, size, Math.round(x), row, color);
    });
    if (block.kind === 'name' && theme.rule) {
      const ruleY = Math.round(y - 4);
      ops.push(`${pdfColor(theme.rule)} RG 1 w ${MARGIN} ${ruleY} m ${PAGE_W - MARGIN} ${ruleY} l S 0 0 0 RG`);
      y -= 8;
    }
  }
  flush();
  if (!pages.length) pages.push('BT 0 0 0 rg /F1 11 Tf 1 0 0 1 54 740 Tm ( ) Tj ET');
  return pages;
}

function pdfColor(hex) {
  const n = Number.parseInt(hex, 16);
  const channel = (shift) => (((n >> shift) & 255) / 255).toFixed(3);
  return `${channel(16)} ${channel(8)} ${channel(0)}`;
}

function wrap(text, size, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  const pushLong = (word) => {
    let chunk = '';
    for (const ch of word) {
      if (chunk && textWidth(chunk + ch, size) > maxWidth) { lines.push(chunk); chunk = ch; }
      else chunk += ch;
    }
    return chunk;
  };
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, size) <= maxWidth) line = next;
    else {
      if (line) lines.push(line);
      line = textWidth(word, size) > maxWidth ? pushLong(word) : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function textWidth(text, size) {
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') units += 278;
    else if ('ilj.,:;\'!|'.includes(ch)) units += 280;
    else if ('frtI1'.includes(ch)) units += 330;
    else if ('mwMW@%'.includes(ch)) units += 860;
    else units += 560;
  }
  return (units / 1000) * size;
}

const WIN_EXTRA = {
  '\u20ac': 0x80, '\u201a': 0x82, '\u0192': 0x83, '\u201e': 0x84, '\u2026': 0x85,
  '\u2020': 0x86, '\u2021': 0x87, '\u02c6': 0x88, '\u2030': 0x89, '\u0160': 0x8a,
  '\u2039': 0x8b, '\u0152': 0x8c, '\u017d': 0x8e, '\u2018': 0x91, '\u2019': 0x92,
  '\u201c': 0x93, '\u201d': 0x94, '\u2022': 0x95, '\u2013': 0x96, '\u2014': 0x97,
  '\u02dc': 0x98, '\u2122': 0x99, '\u0161': 0x9a, '\u203a': 0x9b, '\u0153': 0x9c,
  '\u017e': 0x9e, '\u0178': 0x9f, '\u25cf': 0x95, '\u25aa': 0x95, '\u2010': 0x2d, '\u2011': 0x2d,
};

function pdfEscape(text) {
  let out = '';
  for (const ch of text) {
    const byte = winAnsi(ch);
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out += `\\${String.fromCharCode(byte)}`;
    else if (byte < 32 || byte > 126) out += `\\${byte.toString(8).padStart(3, '0')}`;
    else out += String.fromCharCode(byte);
  }
  return out;
}

function winAnsi(ch) {
  const code = ch.codePointAt(0);
  if (code >= 32 && code <= 126) return code;
  if (code >= 160 && code <= 255) return code;
  return WIN_EXTRA[ch] ?? 0x3f;
}

function encode(text) {
  return new TextEncoder().encode(text);
}

function crc32(bytes) {
  let c = -1;
  for (const byte of bytes) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}

function zipStore(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const file of files) {
    const name = encode(file.name);
    const crc = crc32(file.data);
    const local = Uint8Array.from([
      0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ...u32(crc), ...u32(file.data.length), ...u32(file.data.length),
      ...u16(name.length), 0, 0,
    ]);
    parts.push(local, name, file.data);
    central.push(Uint8Array.from([
      0x50, 0x4b, 0x01, 0x02, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ...u32(crc), ...u32(file.data.length), ...u32(file.data.length),
      ...u16(name.length), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      ...u32(offset),
    ]), name);
    offset += local.length + name.length + file.data.length;
  }
  const centralStart = offset;
  const centralSize = central.reduce((n, part) => n + part.length, 0);
  const end = Uint8Array.from([
    0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0,
    ...u16(files.length), ...u16(files.length),
    ...u32(centralSize), ...u32(centralStart), 0, 0,
  ]);
  return concat([...parts, ...central, end]);
}

function u16(n) { return [n & 255, (n >> 8) & 255]; }
function u32(n) { return [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255]; }

function concat(parts) {
  const total = parts.reduce((n, part) => n + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}
