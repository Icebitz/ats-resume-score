import { sectionKey } from './parse.js';
import { BULLET_RE, escapeHtml, stripBullet, wordCount } from './text.js';

const MARGIN = 54;

/** Page sizes shared by the preview, print, and saved .docx and .pdf files. */
export const PAPER_SIZES = [
  { id: 'letter', label: 'US Letter', cssW: '8.5in', cssH: '11in', ptW: 612, ptH: 792, twW: 12240, twH: 15840 },
  { id: 'a4', label: 'A4', cssW: '210mm', cssH: '297mm', ptW: 595.28, ptH: 841.89, twW: 11906, twH: 16838 },
  { id: 'legal', label: 'US Legal', cssW: '8.5in', cssH: '14in', ptW: 612, ptH: 1008, twW: 12240, twH: 20160 },
];

export function paperById(id) {
  return PAPER_SIZES.find((paper) => paper.id === id) || PAPER_SIZES[0];
}

/** Document themes for the saved resume. The wording stays in one column. */
export const RESUME_THEMES = [
  {
    id: 'classic',
    label: 'Classic',
    blurb: 'Left-aligned Calibri with title-case section labels.',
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
    headingRule: '',
    bullet: '•',
    tight: false,
  },
  {
    id: 'editorial',
    label: 'Editorial',
    blurb: 'Centered serif name, uppercase sections, a rule under the name.',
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
    headingRule: '',
    bullet: '•',
    tight: false,
  },
  {
    id: 'slate',
    label: 'Slate',
    blurb: 'Teal section labels and a teal rule under the name.',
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
    headingRule: '',
    bullet: '•',
    tight: false,
  },
  {
    id: 'compact',
    label: 'Compact',
    blurb: 'Tighter Arial type for a one-page resume.',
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
    headingRule: '',
    bullet: '•',
    tight: true,
  },
  {
    id: 'executive',
    label: 'Executive',
    blurb: 'Large serif name and navy rules under every section.',
    docxFont: 'Georgia',
    pdfBody: 'F3',
    pdfBold: 'F4',
    nameSize: 20,
    headingSize: 11,
    bodySize: 11,
    nameColor: '1B3A4B',
    headingColor: '1B3A4B',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: false,
    rule: '1B3A4B',
    headingRule: '1B3A4B',
    bullet: '•',
    tight: false,
  },
  {
    id: 'modern',
    label: 'Modern',
    blurb: 'Blue accent rail, blue section labels, a rule under the name.',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 20,
    headingSize: 12,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '1F4E79',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '1F4E79',
    headingRule: '',
    bullet: '•',
    tight: false,
  },
  {
    id: 'corporate',
    label: 'Corporate',
    blurb: 'Uppercase Arial name and navy rules under every section.',
    docxFont: 'Arial',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 16,
    headingSize: 11,
    bodySize: 11,
    nameColor: '0B2545',
    headingColor: '0B2545',
    bodyColor: '17202B',
    headingCase: 'upper',
    nameCase: 'upper',
    centerHeader: false,
    rule: '0B2545',
    headingRule: '0B2545',
    bullet: '•',
    tight: false,
  },
  {
    id: 'traditional',
    label: 'Traditional',
    blurb: 'Centered serif header with a rule under every section.',
    docxFont: 'Georgia',
    pdfBody: 'F3',
    pdfBold: 'F4',
    nameSize: 18,
    headingSize: 12,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '17202B',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: true,
    rule: '17202B',
    headingRule: '17202B',
    bullet: '•',
    tight: false,
  },
  {
    id: 'minimal',
    label: 'Minimal',
    blurb: 'Quiet uppercase labels and open spacing.',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 16,
    headingSize: 10,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '5B6B7C',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
  },
  {
    id: 'analyst',
    label: 'Analyst',
    blurb: 'Dense Arial with a rule under every section.',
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
    headingRule: '17202B',
    bullet: '•',
    tight: true,
  },
  {
    id: 'band',
    label: 'Band',
    blurb: 'Full-width color bar across the header, with a square before each section.',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 20,
    headingSize: 12,
    bodySize: 11,
    nameColor: 'FFFFFF',
    headingColor: '17202B',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'band',
    accent: '0F6E68',
    band: '0F6E68',
  },
  {
    id: 'blocks',
    label: 'Blocks',
    blurb: 'Section titles in solid rectangles, with squares beside the name.',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 20,
    headingSize: 11,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: 'FFFFFF',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'blocks',
    accent: '1F4E79',
  },
  {
    id: 'facet',
    label: 'Facet',
    blurb: 'Diamond marks and a color bar beside the header.',
    docxFont: 'Georgia',
    pdfBody: 'F3',
    pdfBold: 'F4',
    nameSize: 20,
    headingSize: 12,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '17202B',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'facet',
    accent: 'C4552A',
  },
  {
    id: 'portrait',
    label: 'Portrait',
    blurb: 'Square photo frame beside the name, with a geometric corner.',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 18,
    headingSize: 12,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '1B3A4B',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '1B3A4B',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'portrait',
    photo: 'square',
    accent: '1B3A4B',
  },
  {
    id: 'medallion',
    label: 'Medallion',
    blurb: 'Circular photo centered above the name.',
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
    rule: '0F6E68',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'medallion',
    photo: 'circle',
    accent: '0F6E68',
  },
  {
    id: 'rail',
    label: 'Rail',
    blurb: 'A color column down the page with a square photo at the top.',
    docxFont: 'Arial',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 18,
    headingSize: 12,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '0B2545',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'rail',
    photo: 'square',
    accent: '0B2545',
  },
  {
    id: 'cameo',
    label: 'Cameo',
    blurb: 'Circular photo beside the name, with teal section labels.',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 18,
    headingSize: 12,
    bodySize: 11,
    nameColor: '0F6E68',
    headingColor: '0F6E68',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'cameo',
    photo: 'circle',
    accent: '0F6E68',
  },
  {
    id: 'mast',
    label: 'Mast',
    blurb: 'Square photo set into a full-width color header.',
    docxFont: 'Calibri',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 20,
    headingSize: 12,
    bodySize: 11,
    nameColor: 'FFFFFF',
    headingColor: '1B3A4B',
    bodyColor: '17202B',
    headingCase: 'title',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'mast',
    photo: 'square',
    accent: '1B3A4B',
    band: '1B3A4B',
  },
  {
    id: 'plaque',
    label: 'Plaque',
    blurb: 'Square photo centered above a serif name.',
    docxFont: 'Georgia',
    pdfBody: 'F3',
    pdfBold: 'F4',
    nameSize: 18,
    headingSize: 11,
    bodySize: 11,
    nameColor: '17202B',
    headingColor: '8A5A32',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: true,
    rule: '8A5A32',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'plaque',
    photo: 'square',
    accent: '8A5A32',
  },
  {
    id: 'ledger',
    label: 'Ledger',
    blurb: 'A green column with a circular photo at the top.',
    docxFont: 'Arial',
    pdfBody: 'F1',
    pdfBold: 'F2',
    nameSize: 18,
    headingSize: 12,
    bodySize: 11,
    nameColor: '1F4E3A',
    headingColor: '1F4E3A',
    bodyColor: '17202B',
    headingCase: 'upper',
    centerHeader: false,
    rule: '',
    headingRule: '',
    bullet: '•',
    tight: false,
    geometry: 'ledger',
    photo: 'circle',
    accent: '1F4E3A',
  },
];

export function resumeThemes() {
  return RESUME_THEMES.map(({ id, label, blurb, photo }) => ({ id, label, blurb, photo: photo || '' }));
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

export function resumeToDocx(text, themeId = 'classic', paperId = 'letter') {
  const xml = documentXml(resumeBlocks(text), themeById(themeId), paperById(paperId));
  const files = [
    { name: '[Content_Types].xml', data: encode(CONTENT_TYPES) },
    { name: '_rels/.rels', data: encode(RELS) },
    { name: 'word/document.xml', data: encode(xml) },
  ];
  return new Blob([zipStore(files)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export function resumeToPdf(text, themeId = 'classic', paperId = 'letter') {
  return new Blob([pdfBytes(resumeBlocks(text), themeById(themeId), paperById(paperId))], { type: 'application/pdf' });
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

function documentXml(blocks, theme, paper = paperById('letter')) {
  const contentTwips = paper.twW - 2160;
  let inHeader = true;
  const paras = blocks.map((block) => {
    const onBand = Boolean(theme.band) && inHeader && block.kind !== 'heading' && block.kind !== 'gap';
    const onChip = theme.geometry === 'blocks' && block.kind === 'heading';
    if (block.kind === 'heading') inHeader = false;
    if (block.kind === 'entry') return entryXml(theme, block, contentTwips);
    if (block.kind === 'gap') return '<w:p/>';
    const pt = block.kind === 'name' ? theme.nameSize : block.kind === 'heading' ? theme.headingSize : theme.bodySize;
    const before = block.kind === 'heading' ? (theme.tight ? 120 : 200) : 0;
    const after = block.kind === 'name' ? (theme.tight ? 40 : 80) : block.kind === 'heading' ? 60 : (theme.tight ? 20 : 40);
    const bold = block.kind === 'name' || block.kind === 'heading' ? '<w:b/>' : '';
    let color = block.kind === 'heading' ? theme.headingColor : block.kind === 'name' ? theme.nameColor : theme.bodyColor;
    if (onBand || onChip) color = 'FFFFFF';
    const center = theme.centerHeader && inHeader;
    const jc = center ? '<w:jc w:val="center"/>' : '';
    const ind = block.kind === 'bullet' ? '<w:ind w:left="360" w:hanging="180"/>' : '';
    const border = block.kind === 'name' && theme.rule
      ? `<w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${theme.rule}"/></w:pBdr>`
      : block.kind === 'heading' && theme.headingRule
        ? `<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${theme.headingRule}"/></w:pBdr>`
        : theme.geometry === 'facet' && block.kind === 'name'
          ? `<w:pBdr><w:left w:val="single" w:sz="24" w:space="8" w:color="${theme.accent}"/></w:pBdr>`
          : '';
    const shd = onBand
      ? `<w:shd w:val="clear" w:color="auto" w:fill="${theme.band}"/>`
      : onChip
        ? `<w:shd w:val="clear" w:color="auto" w:fill="${theme.accent}"/>`
        : '';
    const body = markedText(theme, block);
    return `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/>${jc}${ind}${border}${shd}</w:pPr><w:r><w:rPr>${bold}<w:color w:val="${color}"/><w:sz w:val="${pt * 2}"/><w:szCs w:val="${pt * 2}"/><w:rFonts w:ascii="${theme.docxFont}" w:hAnsi="${theme.docxFont}" w:cs="${theme.docxFont}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(body)}</w:t></w:r></w:p>`;
  }).join('');
  const sidebar = theme.geometry === 'rail' || theme.geometry === 'ledger';
  const inner = sidebar ? railTable(theme, paras, contentTwips) : `${photoXml(theme)}${paras}`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${inner}<w:sectPr><w:pgSz w:w="${paper.twW}" w:h="${paper.twH}"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="0" w:footer="0"/></w:sectPr></w:body>
</w:document>`;
}

function photoXml(theme, border = theme.accent || '17202B') {
  if (!theme.photo) return '';
  return `<w:tbl><w:tblPr><w:tblW w:w="1400" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="12" w:space="0" w:color="${border}"/><w:left w:val="single" w:sz="12" w:space="0" w:color="${border}"/><w:bottom w:val="single" w:sz="12" w:space="0" w:color="${border}"/><w:right w:val="single" w:sz="12" w:space="0" w:color="${border}"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="1400"/></w:tblGrid><w:tr><w:trPr><w:trHeight w:val="1400" w:hRule="atLeast"/></w:trPr><w:tc><w:tcPr><w:tcW w:w="1400" w:type="dxa"/><w:vAlign w:val="center"/><w:shd w:val="clear" w:color="auto" w:fill="F4F7F8"/></w:tcPr><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${runXml(theme, 'Photo', { color: '5B6B7C', size: 10 })}</w:p></w:tc></w:tr></w:tbl>`;
}

function railTable(theme, paras, contentTwips) {
  const main = Math.max(1440, contentTwips - 1800);
  return `<w:tbl><w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/></w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="1800"/><w:gridCol w:w="${main}"/></w:tblGrid><w:tr><w:tc><w:tcPr><w:tcW w:w="1800" w:type="dxa"/><w:shd w:val="clear" w:color="auto" w:fill="${theme.accent}"/><w:vAlign w:val="top"/></w:tcPr>${photoXml(theme, 'FFFFFF')}<w:p/></w:tc><w:tc><w:tcPr><w:tcW w:w="${main}" w:type="dxa"/></w:tcPr>${paras}</w:tc></w:tr></w:tbl>`;
}

function xmlEscape(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function runXml(theme, text, { bold = false, color, size }) {
  return `<w:r><w:rPr>${bold ? '<w:b/>' : ''}<w:color w:val="${color}"/><w:sz w:val="${size * 2}"/><w:szCs w:val="${size * 2}"/><w:rFonts w:ascii="${theme.docxFont}" w:hAnsi="${theme.docxFont}" w:cs="${theme.docxFont}"/></w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r>`;
}

function entryXml(theme, block, contentTwips) {
  const size = theme.bodySize;
  const before = theme.tight ? 80 : 140;
  const date = block.when
    ? `<w:r><w:tab/></w:r>${runXml(theme, block.when, { color: '5B6B7C', size })}`
    : '';
  const head = `<w:p><w:pPr><w:spacing w:before="${before}" w:after="0"/><w:tabs><w:tab w:val="right" w:pos="${contentTwips}"/></w:tabs></w:pPr>${runXml(theme, block.title, { bold: true, color: theme.bodyColor, size })}${date}</w:p>`;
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

function pdfBytes(blocks, theme, paper = paperById('letter')) {
  const pages = layoutPages(blocks, theme, paper);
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
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pdfNum(paper.ptW)} ${pdfNum(paper.ptH)}] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> >>`;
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

function photoSrc(url) {
  const value = String(url || '').trim();
  return /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/i.test(value) ? escapeHtml(value) : '';
}

function photoHtml(theme, photoUrl) {
  const src = photoSrc(photoUrl);
  const shape = theme.photo === 'circle' ? ' is-circle' : '';
  const image = src ? `<img src="${src}" alt="">` : '<span>Photo</span>';
  return `<div class="sheet-photo${shape}${src ? ' has-image' : ''}" role="img" aria-label="Photo area">${image}</div>`;
}

export function resumePreviewHtml(text, themeId = 'classic', photoUrl = '') {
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
  const marks = theme.geometry === 'facet' || theme.geometry === 'blocks'
    ? '<div class="sheet-marks" aria-hidden="true"><i></i><i></i><i></i></div>'
    : '';
  const rail = theme.geometry === 'rail' || theme.geometry === 'ledger' ? '<div class="sheet-rail-bar" aria-hidden="true"></div>' : '';
  const photo = theme.photo ? photoHtml(theme, photoUrl) : '';
  const head = marks || header ? `<div class="sheet-header">${marks}${header}</div>` : '';
  const main = body ? `<div class="sheet-main">${body}</div>` : '';
  const flags = [
    theme.centerHeader ? 'is-centered' : '',
    theme.tight ? 'is-tight' : '',
    theme.rule ? 'has-name-rule' : '',
    theme.headingRule ? 'has-heading-rule' : '',
    theme.headingCase === 'upper' ? 'is-upper' : '',
    theme.photo ? 'has-photo' : '',
  ].filter(Boolean).join(' ');
  return `<div class="sheet sheet-${theme.id}${flags ? ` ${flags}` : ''}">${rail}${photo}${head}${main}</div>`;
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
  if (block.kind === 'name' && theme.nameCase === 'upper') return block.text.toUpperCase();
  return block.text;
}

function markedText(theme, block) {
  const text = displayText(theme, block);
  return block.kind === 'bullet' ? `${block.mark || theme.bullet} ${text}` : text;
}

function pdfNum(n) {
  return (Math.round(n * 100) / 100).toString();
}

function pdfRect(ops, x, y, w, h, fill) {
  ops.push(`${pdfColor(fill)} rg ${pdfNum(x)} ${pdfNum(y)} ${pdfNum(w)} ${pdfNum(h)} re f`);
}

function pdfDiamond(ops, x, y, r, fill) {
  ops.push(`${pdfColor(fill)} rg ${pdfNum(x)} ${pdfNum(y + r)} m ${pdfNum(x + r)} ${pdfNum(y)} l ${pdfNum(x)} ${pdfNum(y - r)} l ${pdfNum(x - r)} ${pdfNum(y)} l h f`);
}

function pdfCircle(ops, cx, cy, r, fill, stroke) {
  const k = 0.5523;
  const p = (x, y) => `${pdfNum(x)} ${pdfNum(y)}`;
  ops.push(`${pdfColor(fill)} rg ${pdfColor(stroke)} RG 3 w`);
  ops.push(`${p(cx, cy + r)} m`);
  ops.push(`${p(cx + k * r, cy + r)} ${p(cx + r, cy + k * r)} ${p(cx + r, cy)} c`);
  ops.push(`${p(cx + r, cy - k * r)} ${p(cx + k * r, cy - r)} ${p(cx, cy - r)} c`);
  ops.push(`${p(cx - k * r, cy - r)} ${p(cx - r, cy - k * r)} ${p(cx - r, cy)} c`);
  ops.push(`${p(cx - r, cy + k * r)} ${p(cx - k * r, cy + r)} ${p(cx, cy + r)} c`);
  ops.push('b');
}

function layoutPages(blocks, theme, paper = paperById('letter')) {
  const PAGE_W = paper.ptW;
  const PAGE_H = paper.ptH;
  const pages = [];
  let ops = [];
  let y = PAGE_H - MARGIN;
  let inHeader = true;
  let pageIndex = 0;
  let chromeReady = false;
  const rail = theme.geometry === 'rail';
  const sidebar = rail || theme.geometry === 'ledger';
  const contentLeft = sidebar ? 108 : MARGIN;
  const width = PAGE_W - MARGIN - contentLeft;
  const photoSize = 72;
  const flush = () => {
    if (ops.length) {
      pages.push(ops.join('\n'));
      pageIndex += 1;
    }
    ops = [];
    y = PAGE_H - MARGIN;
    chromeReady = false;
  };
  const drawAt = (font, size, x, yPos, text, color) => {
    ops.push(`BT ${pdfColor(color)} rg /${font} ${size} Tf 1 0 0 1 ${Math.round(x)} ${Math.round(yPos)} Tm (${pdfEscape(text)}) Tj ET`);
  };
  const photoLabel = (x, yPos, size) => {
    const label = 'Photo';
    drawAt(theme.pdfBody, 8, x + (size - textWidth(label, 8)) / 2, yPos + size / 2 - 3, label, '5B6B7C');
  };
  const startPage = () => {
    if (chromeReady) return;
    chromeReady = true;
    if (!sidebar) return;
    pdfRect(ops, 0, 0, 92, PAGE_H, theme.accent);
    if (pageIndex !== 0) return;
    if (theme.geometry === 'ledger') {
      const r = 26;
      const cx = 46;
      const cy = PAGE_H - 36 - r;
      pdfCircle(ops, cx, cy, r, 'F4F7F8', 'FFFFFF');
      photoLabel(cx - r, cy - r, r * 2);
      return;
    }
    const x = 20;
    const y0 = PAGE_H - 36 - 52;
    pdfRect(ops, x, y0, 52, 52, 'F4F7F8');
    ops.push(`${pdfColor('FFFFFF')} RG 1.5 w ${x} ${y0} 52 52 re S`);
    photoLabel(x, y0, 52);
  };
  const line = (font, size, x, text, color) => {
    const lead = Math.ceil(size * 1.35);
    if (y - lead < MARGIN) flush();
    startPage();
    y -= lead;
    drawAt(font, size, x, y, text, color);
  };
  if (theme.geometry === 'medallion') {
    const r = 36;
    const cx = PAGE_W / 2;
    const cy = PAGE_H - 46 - r;
    pdfCircle(ops, cx, cy, r, 'F4F7F8', theme.accent);
    photoLabel(cx - r, cy - r, r * 2);
    y = cy - r - 18;
  }
  if (theme.geometry === 'cameo') {
    const r = 32;
    const cx = MARGIN + r;
    const cy = PAGE_H - MARGIN - r;
    pdfCircle(ops, cx, cy, r, 'F4F7F8', theme.accent);
    photoLabel(cx - r, cy - r, r * 2);
  }
  if (theme.geometry === 'plaque') {
    const size = 72;
    const x = (PAGE_W - size) / 2;
    const y0 = PAGE_H - MARGIN - size;
    pdfRect(ops, x, y0, size, size, 'F4F7F8');
    ops.push(`${pdfColor(theme.accent)} RG 3 w ${x} ${y0} ${size} ${size} re S`);
    photoLabel(x, y0, size);
    y = y0 - 16;
  }
  if (theme.geometry === 'portrait') {
    const x = MARGIN;
    const y0 = PAGE_H - MARGIN - photoSize;
    pdfRect(ops, x, y0, photoSize, photoSize, 'F4F7F8');
    ops.push(`${pdfColor(theme.accent)} RG 1.5 w ${x} ${y0} ${photoSize} ${photoSize} re S`);
    pdfRect(ops, x + photoSize - 8, y0 + photoSize - 8, 14, 14, theme.accent);
    photoLabel(x, y0, photoSize);
  }
  const bandBottom = PAGE_H - 140;
  if (theme.band) {
    pdfRect(ops, 0, bandBottom, PAGE_W, 140, theme.band);
    y = PAGE_H - 36;
  }
  if (theme.geometry === 'mast') {
    const size = 64;
    const x = 36;
    const y0 = PAGE_H - 36 - size;
    pdfRect(ops, x, y0, size, size, 'F4F7F8');
    ops.push(`${pdfColor('FFFFFF')} RG 1.5 w ${x} ${y0} ${size} ${size} re S`);
    photoLabel(x, y0, size);
  }
  const drawEntry = (block) => {
    const size = theme.bodySize;
    const lead = Math.ceil(size * 1.35);
    y -= theme.tight ? 4 : 8;
    const dateWidth = block.when ? textWidth(block.when, size) : 0;
    const titleMax = block.when ? Math.max(120, width - dateWidth - 16) : width;
    wrap(block.title, size, titleMax).forEach((row, i) => {
      if (y - lead < MARGIN) flush();
      startPage();
      y -= lead;
      drawAt(theme.pdfBold, size, contentLeft, y, row, theme.bodyColor);
      if (i === 0 && block.when) drawAt(theme.pdfBody, size, Math.round(PAGE_W - MARGIN - dateWidth), y, block.when, '5B6B7C');
    });
    const detail = [block.org, block.where].filter(Boolean).join(' · ');
    for (const row of detail ? wrap(detail, size, width) : []) {
      if (y - lead < MARGIN) flush();
      startPage();
      y -= lead;
      drawAt(theme.pdfBody, size, contentLeft, y, row, '334155');
    }
    for (const row of block.note ? wrap(block.note, size, width) : []) {
      if (y - lead < MARGIN) flush();
      startPage();
      y -= lead;
      drawAt(theme.pdfBody, size, contentLeft, y, row, '334155');
    }
  };
  for (const block of blocks) {
    const wasHeader = inHeader;
    if (block.kind === 'heading') inHeader = false;
    if (block.kind === 'heading' && wasHeader && pageIndex === 0 && (theme.geometry === 'portrait' || theme.geometry === 'cameo')) {
      const drop = theme.geometry === 'cameo' ? 64 : photoSize;
      const floor = PAGE_H - MARGIN - drop - 16;
      if (y > floor) y = floor;
    }
    if (block.kind === 'heading' && wasHeader && pageIndex === 0 && theme.band) {
      const floor = bandBottom - 14;
      if (y > floor) y = floor;
    }
    startPage();
    if (block.kind === 'gap') { y -= theme.tight ? 4 : 8; continue; }
    if (block.kind === 'entry') {
      drawEntry(block);
      continue;
    }
    const size = block.kind === 'name' ? theme.nameSize : block.kind === 'heading' ? theme.headingSize : theme.bodySize;
    const font = block.kind === 'name' || block.kind === 'heading' ? theme.pdfBold : theme.pdfBody;
    let color = block.kind === 'heading' ? theme.headingColor : block.kind === 'name' ? theme.nameColor : theme.bodyColor;
    if (theme.band && wasHeader && block.kind !== 'heading') {
      const lead = Math.ceil(size * 1.35);
      if (y - lead > bandBottom + 6) color = 'FFFFFF';
    }
    const hang = block.kind === 'bullet' ? 14 : 0;
    const beside = wasHeader && block.kind !== 'heading' && pageIndex === 0 && (theme.geometry === 'portrait' || theme.geometry === 'cameo' || theme.geometry === 'mast');
    const photoPad = theme.geometry === 'cameo' ? 76 : theme.geometry === 'mast' ? 58 : photoSize + 12;
    const left = contentLeft + (beside ? photoPad : 0);
    const lineWidth = width - (beside ? photoPad : 0);
    const center = theme.centerHeader && wasHeader && !beside;
    if ((theme.geometry === 'blocks' || theme.geometry === 'facet') && block.kind === 'name') {
      for (let i = 0; i < 3; i++) {
        if (theme.geometry === 'facet') pdfDiamond(ops, left + 6 + i * 14, y - 8, 4, theme.accent);
        else pdfRect(ops, left + i * 14, y - 14, 8, 8, theme.accent);
      }
      y -= 18;
    }
    if (theme.geometry === 'blocks' && block.kind === 'heading') {
      const label = markedText(theme, block);
      const chipW = Math.min(lineWidth, textWidth(label, size) + 12);
      const chipH = size + 8;
      if (y - chipH < MARGIN) flush();
      startPage();
      y -= chipH;
      pdfRect(ops, left, y - 2, chipW, chipH, theme.accent);
      drawAt(font, size, left + 6, y + 2, label, 'FFFFFF');
      continue;
    }
    if (theme.geometry === 'facet' && block.kind === 'heading') {
      const lead = Math.ceil(size * 1.35);
      if (y - lead < MARGIN) flush();
      startPage();
      pdfDiamond(ops, left + 4, y - lead / 2, 4, theme.accent);
    }
    const wrapped = wrap(markedText(theme, block), size, Math.max(80, lineWidth - hang - (theme.geometry === 'facet' && block.kind === 'heading' ? 14 : 0)));
    if (block.kind === 'heading') y -= theme.tight ? 3 : 6;
    wrapped.forEach((row, i) => {
      const rowWidth = textWidth(row, size);
      const indent = theme.geometry === 'facet' && block.kind === 'heading' ? 14 : 0;
      const x = center ? Math.max(left, (PAGE_W - rowWidth) / 2) : left + indent + (i > 0 ? hang : 0);
      line(font, size, Math.round(x), row, color);
    });
    if (block.kind === 'name' && theme.rule) {
      const ruleY = Math.round(y - 4);
      const ruleLeft = beside ? left : contentLeft;
      ops.push(`${pdfColor(theme.rule)} RG 1 w ${ruleLeft} ${ruleY} m ${PAGE_W - MARGIN} ${ruleY} l S 0 0 0 RG`);
      y -= 8;
    }
    if (block.kind === 'heading' && theme.headingRule) {
      const ruleY = Math.round(y - 3);
      ops.push(`${pdfColor(theme.headingRule)} RG 0.75 w ${contentLeft} ${ruleY} m ${PAGE_W - MARGIN} ${ruleY} l S 0 0 0 RG`);
      y -= 6;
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
