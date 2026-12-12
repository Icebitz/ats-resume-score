import { headingKey } from './parse.js';
import { BULLET_RE, stripBullet } from './text.js';

const PAGE_W = 612;
const PAGE_H = 792;
const MARGIN = 54;

/** Turn the raised resume into blocks a document can lay out. */
export function resumeBlocks(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let named = false;
  for (const raw of lines) {
    const trimmed = raw.trim().replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
    if (!trimmed) {
      if (blocks.length && blocks.at(-1).kind !== 'gap') blocks.push({ kind: 'gap' });
      continue;
    }
    if (!named) {
      named = true;
      if (!headingKey(trimmed) && !BULLET_RE.test(raw) && trimmed.length <= 80) {
        blocks.push({ kind: 'name', text: trimmed });
        continue;
      }
    }
    if (headingKey(trimmed)) {
      blocks.push({ kind: 'heading', text: trimmed.replace(/[:\-–—_=*#|]+$/g, '').trim() });
      continue;
    }
    if (BULLET_RE.test(raw)) {
      blocks.push({ kind: 'bullet', text: stripBullet(raw) });
      continue;
    }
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

export function resumeToDocx(text) {
  const xml = documentXml(resumeBlocks(text));
  const files = [
    { name: '[Content_Types].xml', data: encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: encode(RELS) },
    { name: 'word/document.xml', data: encode(xml) },
  ];
  return new Blob([zipStore(files)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export function resumeToPdf(text) {
  return new Blob([pdfBytes(resumeBlocks(text))], { type: 'application/pdf' });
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

function documentXml(blocks) {
  const paras = blocks.map((block) => {
    if (block.kind === 'gap') return '<w:p/>';
    const size = block.kind === 'name' ? 32 : block.kind === 'heading' ? 24 : 22;
    const before = block.kind === 'heading' ? 200 : 0;
    const after = block.kind === 'name' ? 80 : block.kind === 'heading' ? 60 : 40;
    const bold = block.kind === 'name' || block.kind === 'heading' ? '<w:b/>' : '';
    const ind = block.kind === 'bullet' ? '<w:ind w:left="360" w:hanging="180"/>' : '';
    const body = block.kind === 'bullet' ? `• ${block.text}` : block.text;
    return `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/>${ind}</w:pPr><w:r><w:rPr>${bold}<w:sz w:val="${size}"/><w:szCs w:val="${size}"/><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/></w:rPr><w:t xml:space="preserve">${xmlEscape(body)}</w:t></w:r></w:p>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${paras}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="0" w:footer="0"/></w:sectPr></w:body>
</w:document>`;
}

function xmlEscape(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function pdfBytes(blocks) {
  const pages = layoutPages(blocks);
  const objects = [];
  const pageIds = [];
  const fontRegular = 3;
  const fontBold = 4;
  objects[fontRegular] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[fontBold] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
  let next = 5;
  for (const stream of pages) {
    const contentId = next++;
    const pageId = next++;
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> >>`;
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

function layoutPages(blocks) {
  const pages = [];
  let ops = [];
  let y = PAGE_H - MARGIN;
  const width = PAGE_W - MARGIN * 2;
  const flush = () => { if (ops.length) pages.push(ops.join('\n')); ops = []; y = PAGE_H - MARGIN; };
  const line = (font, size, x, text) => {
    const lead = Math.ceil(size * 1.35);
    if (y - lead < MARGIN) flush();
    y -= lead;
    ops.push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${pdfEscape(text)}) Tj ET`);
  };
  for (const block of blocks) {
    if (block.kind === 'gap') { y -= 8; continue; }
    const size = block.kind === 'name' ? 16 : block.kind === 'heading' ? 12 : 11;
    const font = block.kind === 'name' || block.kind === 'heading' ? 'F2' : 'F1';
    const hang = block.kind === 'bullet' ? 14 : 0;
    const max = width - hang;
    const wrapped = wrap(block.kind === 'bullet' ? `• ${block.text}` : block.text, size, max);
    if (block.kind === 'heading') y -= 6;
    wrapped.forEach((row, i) => line(font, size, MARGIN + (i > 0 ? hang : 0), row));
  }
  flush();
  if (!pages.length) pages.push('BT /F1 11 Tf 1 0 0 1 54 740 Tm ( ) Tj ET');
  return pages;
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
