import { BULLET_RE, stripBullet, wordCount } from './text.js';

const RESUME_HEADINGS = [
  ['summary', /^(professional\s+)?(summary|profile|objective|about( me)?|career (summary|objective)|overview|highlights)$/],
  ['experience', /^((professional|work|relevant|employment|career)\s+)?(experience|history|employment)( history)?$|^work history$|^employment$/],
  ['education', /^(education|academic background|academics|education (and|&) training|((professional|academic|educational|key|core)\s+)?qualifications?( (and|&) (certifications?|training|education))?)$/],
  ['skills', /^((technical|core|key|relevant)\s+)?(skills|competencies|technologies|tech stack|tools|expertise|proficiencies)( (and|&) (tools|technologies|expertise))?$/],
  ['projects', /^((selected|personal|key|side)\s+)?projects$/],
  ['certifications', /^(certifications?|licenses?( (and|&) certifications?)?|certificates?)$/],
  ['awards', /^(awards|honors|honours|achievements|awards (and|&) honors)$/],
  ['other', /^(publications|volunteer(ing)?( experience)?|languages|interests|activities|leadership|references|additional( information)?)$/],
];

export function headingKey(line) {
  const t = headingLabel(line);
  if (!t || t.split(/\s+/).length > 5 || /[.!?,]$/.test(t)) return null;
  for (const [key, re] of RESUME_HEADINGS) if (re.test(t)) return key;
  return null;
}

// Category labels inside a skills section ("Languages", "Frameworks") are not new resume sections.
const SKILL_SUBHEAD = /^(languages?|programming languages?|spoken languages?|frameworks?( (and|&) libraries)?|libraries|databases?|tools( (and|&) (technologies|platforms))?|platforms?|cloud( (and|&) devops)?|devops|frontend|backend|front[\s-]end|back[\s-]end|testing|security|soft skills|technologies|markup|styling|mobile|infrastructure|other( skills| technologies)?|additional( skills| technologies)?)$/;
const HUMAN_LANGUAGE = /^(english|spanish|french|german|czech|chinese|mandarin|hindi|arabic|portuguese|japanese|korean|italian|russian|ukrainian|polish|dutch|turkish|vietnamese|slovak|native|fluent|bilingual|conversational)\b/i;

function headingLabel(line) {
  return String(line || '').replace(/[:\-–—_=*#|]+$/g, '').replace(/^[#*\s]+/, '').trim().toLowerCase();
}

/**
 * Heading for this line. A skill-category label stays in the skills section
 * when the next line is another skill, and a real Languages section still breaks out.
 */
export function sectionKey(line, current = '', nextLine = '') {
  const key = headingKey(line);
  if (!key || current !== 'skills') return key;
  if (key === 'skills' || !SKILL_SUBHEAD.test(headingLabel(line))) return key;
  if (HUMAN_LANGUAGE.test(String(nextLine || '').trim())) return key;
  return null;
}

/**
 * Split a resume into sections and bullets. Every line keeps its character offset
 * into the original text so later stages can annotate it.
 */
export function parseResume(text) {
  const lines = [];
  let offset = 0;
  for (const raw of text.split('\n')) {
    lines.push({ raw, start: offset });
    offset += raw.length + 1;
  }

  const sections = { header: [] };
  let current = 'header';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.raw.trim();
    if (!trimmed) continue;
    const key = sectionKey(trimmed, current, nextContent(lines, i));
    if (key) {
      current = key;
      sections[current] ??= [];
      continue;
    }
    (sections[current] ??= []).push(line);
  }

  const bullets = [];
  for (const [section, sLines] of Object.entries(sections)) {
    if (section === 'skills' || section === 'header' || section === 'education') continue;
    for (const line of sLines) {
      const isBullet = BULLET_RE.test(line.raw);
      const content = stripBullet(line.raw);
      // Unbulleted resumes: treat full sentences in experience/projects as bullets.
      const words = wordCount(content);
      const looksLikeStatement = (section === 'experience' || section === 'projects') && (words >= 7 || (words >= 4 && /[.!]$/.test(content))) && !looksLikeRoleLine(content);
      if (isBullet || looksLikeStatement) {
        bullets.push({ text: content, section, start: line.start + line.raw.indexOf(content), explicit: isBullet });
      }
    }
  }

  const sectionText = (keys) =>
    keys.flatMap((k) => (sections[k] || []).map((l) => l.raw)).join('\n');

  return { lines, sections, bullets, sectionText, hasSection: (k) => Boolean(sections[k]) };
}

function nextContent(lines, index) {
  for (let i = index + 1; i < lines.length; i++) {
    const trimmed = lines[i].raw.trim();
    if (trimmed) return trimmed;
  }
  return '';
}

/**
 * Rebuild text from PDF.js text items. A skills list is often one item per row
 * or per cell, and joining those items with no space turns "Python" + "React"
 * into "PythonReact", which no longer matches either skill.
 */
export function layoutPdfText(items) {
  if (!items?.length) return '';
  const runs = [];
  for (const item of items) {
    if (!item?.str) continue;
    const t = item.transform;
    if (!Array.isArray(t)) {
      runs.push({ str: item.str, x: null, eol: Boolean(item.hasEOL) });
      continue;
    }
    const size = Math.hypot(t[2], t[3]) || item.height || 10;
    runs.push({
      str: item.str,
      x: t[4],
      y: t[5],
      w: item.width || 0,
      size,
    });
  }
  if (!runs.length) return '';
  if (runs.some((run) => run.x == null)) {
    const lines = [];
    let line = '';
    for (const run of runs) {
      line += run.str;
      if (run.eol) {
        lines.push(line.replace(/[ \t]+$/g, ''));
        line = '';
      }
    }
    if (line) lines.push(line.replace(/[ \t]+$/g, ''));
    return lines.join('\n');
  }

  runs.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const run of runs) {
    const line = lines.at(-1);
    const tol = Math.max(line?.size || 0, run.size) * 0.45;
    if (line && Math.abs(line.y - run.y) <= tol) {
      line.runs.push(run);
      line.size = Math.max(line.size, run.size);
    } else {
      lines.push({ y: run.y, size: run.size, runs: [run] });
    }
  }
  return lines.map((line) => joinPdfRuns(line.runs, line.size)).join('\n');
}

function joinPdfRuns(runs, size) {
  const parts = [...runs].sort((a, b) => a.x - b.x);
  let text = '';
  let end = null;
  const gapForSpace = Math.max(0.8, size * 0.12);
  for (let i = 0; i < parts.length; i++) {
    const run = parts[i];
    const prev = parts[i - 1];
    const wrapped = prev && run.x <= prev.x + 1;
    const gap = end != null && run.x - end > gapForSpace;
    if (prev && (gap || wrapped) && !/\s$/.test(text) && !/^\s/.test(run.str)) text += wrapped ? '\n' : ' ';
    text += run.str;
    const width = run.w > 0 ? run.w : run.str.length * size * 0.45;
    end = run.x + width;
  }
  return text.replace(/[ \t]+$/g, '');
}

function looksLikeRoleLine(s) {
  // "Senior Engineer, Acme Corp — 2019 – Present"
  return /\b(19|20)\d{2}\b/.test(s) && wordCount(s) <= 14 && !/[.]$/.test(s);
}

// ---------------------------------------------------------------- Job description

const JD_MODES = [
  ['preferred', /(prefer|nice[\s-]to[\s-]have|bonus|a plus|desired|desirable|good[\s-]to[\s-]have|ideally|extra credit|stand out)/],
  ['required', /(requir|qualific|must|what you('ll)?\s*(need|bring)|you (have|bring|are)|who you are|skills|experience|minimum|basic|about you|requirements|what we('re)? look)/],
  ['responsibilities', /(responsib|what you('ll)?\s*(do|work)|duties|the role|role overview|day[\s-]to[\s-]day|in this role|your impact|you will|what you will)/],
  ['about', /(about (us|the company|the team|[a-z]+$)|who we are|our (mission|story|culture)|benefits|perks|what we offer|compensation|equal opportunity|eeo)/],
];

export const MODE_WEIGHT = { required: 3, responsibilities: 2, general: 2, preferred: 1, about: 0.25 };

function jdHeadingMode(line) {
  const t = line.trim().replace(/^[#*\s]+/, '').toLowerCase();
  if (!t || BULLET_RE.test(line)) return null;
  const words = t.split(/\s+/).length;
  const looksHeading = (words <= 8 && /:$/.test(t)) || (words <= 6 && !/[.,;]$/.test(t) && !/^\W/.test(t));
  if (!looksHeading) return null;
  for (const [mode, re] of JD_MODES) if (re.test(t)) return mode;
  return null;
}

/** Annotate every JD line with a mode (required / preferred / ...) and a weight. */
export function parseJobDescription(text) {
  const out = [];
  let mode = 'general';
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const headingMode = jdHeadingMode(raw);
    if (headingMode && wordCount(line) <= 8) {
      mode = headingMode;
      out.push({ text: line, mode, weight: MODE_WEIGHT[mode], heading: true });
      continue;
    }
    let lineMode = mode;
    if (/(preferred|nice[\s-]to[\s-]have|is a plus|are a plus|a bonus|bonus points|^bonus\b|desirable)/i.test(line)) lineMode = 'preferred';
    else if (mode !== 'about' && /\b(required|must have|must be|minimum of|at least)\b/i.test(line)) lineMode = 'required';
    out.push({ text: line, mode: lineMode, weight: MODE_WEIGHT[lineMode], heading: false });
  }
  return { lines: out, title: extractTitle(text) };
}

const SENIORITY = /\b(senior|sr\.?|junior|jr\.?|lead|staff|principal|head|chief|associate|entry[\s-]level|mid[\s-]level|intern|ii|iii|iv|i)\b/gi;

export function extractTitle(text) {
  const explicit = text.match(/^\s*(?:job\s+title|title|position|role)\s*[:\-–—]\s*(.+)$/im);
  if (explicit) return cleanTitle(explicit[1]);

  const first = text.split('\n').map((l) => l.trim()).find(Boolean) || '';
  if (
    first &&
    wordCount(first) <= 9 &&
    !/[.!?]$/.test(first) &&
    !/^(about|company|we are|we're|job description|description|overview|who we are|summary)\b/i.test(first)
  ) {
    return cleanTitle(first);
  }

  const seeking = text.match(/(?:hiring|seeking|looking for|recruiting)\s+(?:an?\s+|the\s+|our\s+(?:next|first)\s+)?((?:[A-Z][\w+#/&.-]*\s*){1,6})/);
  if (seeking) return cleanTitle(seeking[1]);
  return null;
}

function cleanTitle(t) {
  return t
    .replace(/\s*[\(\[].*?[\)\]]\s*/g, ' ')
    .replace(/\s+(?:at|@|-|–|—|\|)\s+.*$/, '')
    .replace(/[,:;].*$/, '')
    .trim() || null;
}

export function titleCoreWords(title) {
  return title.replace(SENIORITY, ' ').split(/[^A-Za-z0-9+#.]+/).filter((w) => w.length > 1);
}

// ---------------------------------------------------------------- Years of experience

export function requiredYears(jdLines) {
  let best = null;
  for (const { text, mode } of jdLines) {
    if (mode === 'about') continue;
    const re = /(\d{1,2})\s*\+?\s*(?:(?:-|–|to)\s*(\d{1,2})\s*)?\+?\s*(?:years?|yrs?)\b/gi;
    let m;
    while ((m = re.exec(text))) {
      const n = Number(m[1]);
      if (n < 1 || n > 20) continue;
      const context = text.slice(m.index, m.index + 90).toLowerCase();
      if (!/experience|exp\b|working|professional|industry|background|track/.test(context) && !/experience/.test(text.toLowerCase())) continue;
      const candidate = { years: n, preferred: mode === 'preferred', text };
      if (!best || (best.preferred && !candidate.preferred) || (best.preferred === candidate.preferred && n > best.years)) best = candidate;
    }
  }
  return best;
}

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const DATE = String.raw`(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?\s+\d{4}|\d{1,2}\s*/\s*\d{4}|\d{4})`;
const RANGE_RE = new RegExp(String.raw`(${DATE})\s*(?:-|–|—|to|until)\s*(${DATE}|present|current|now|today|ongoing)`, 'gi');

function toMonthIndex(s, now) {
  const t = s.toLowerCase().trim();
  if (/present|current|now|today|ongoing/.test(t)) return now.getFullYear() * 12 + now.getMonth();
  let m = t.match(/^([a-z]+)\.?,?\s+(\d{4})$/);
  if (m) return Number(m[2]) * 12 + (MONTHS[m[1].slice(0, 4)] ?? MONTHS[m[1].slice(0, 3)] ?? 0);
  m = t.match(/^(\d{1,2})\s*\/\s*(\d{4})$/);
  if (m) return Number(m[2]) * 12 + Math.max(0, Math.min(11, Number(m[1]) - 1));
  m = t.match(/^(\d{4})$/);
  if (m) return Number(m[1]) * 12;
  return null;
}

/** Total years covered by employment date ranges (overlaps merged), plus any explicit "X years of experience" claim. */
export function resumeYears(resume, now = new Date()) {
  const source = resume.hasSection('experience') ? resume.sectionText(['experience']) : resume.sectionText(['header', 'summary', 'experience', 'projects', 'other']);
  const intervals = [];
  let m;
  RANGE_RE.lastIndex = 0;
  while ((m = RANGE_RE.exec(source))) {
    const a = toMonthIndex(m[1], now);
    let b = toMonthIndex(m[2], now);
    if (a == null || b == null) continue;
    if (/^\d{4}$/.test(m[2].trim())) b += 11; // "2019 - 2021" covers the end year
    if (b < a || b - a > 12 * 45) continue;
    intervals.push([a, b + 1]);
  }
  intervals.sort((x, y) => x[0] - y[0]);
  let months = 0;
  let cur = null;
  for (const iv of intervals) {
    if (!cur || iv[0] > cur[1]) {
      if (cur) months += cur[1] - cur[0];
      cur = [...iv];
    } else cur[1] = Math.max(cur[1], iv[1]);
  }
  if (cur) months += cur[1] - cur[0];

  const whole = resume.lines.map((l) => l.raw).join('\n');
  const claim = whole.match(/(\d{1,2})\s*\+?\s*(?:years?|yrs?)(?:\s+of)?\s+(?:[a-z-]+\s+){0,3}experience/i);
  const claimed = claim ? Number(claim[1]) : 0;
  const fromDates = Math.round((months / 12) * 10) / 10;
  return { years: Math.max(fromDates, claimed), fromDates, claimed, rangesFound: intervals.length };
}

/** True when each role's end date is the same as or earlier than the role above it. */
export function roleOrder(resume, now = new Date()) {
  const source = resume.hasSection('experience') ? resume.sectionText(['experience']) : '';
  const ends = [];
  RANGE_RE.lastIndex = 0;
  let m;
  while ((m = RANGE_RE.exec(source))) {
    const end = toMonthIndex(m[2], now);
    if (end != null) ends.push(end);
  }
  if (ends.length < 2) return { checked: false, chronological: true };
  return { checked: true, chronological: ends.every((end, i) => i === 0 || ends[i - 1] >= end) };
}

// ---------------------------------------------------------------- Education

const EDU_LEVELS = [
  [5, 'Doctorate', /\b(?:ph\.?\s?d\.?|doctorate|doctoral|d\.phil)(?![a-z])/i],
  [4, "Master's", /\b(?:master'?s?|m\.s\.|msc|m\.sc\.?|mba|m\.eng\.?|meng|m\.a\.|mphil|m\.tech)(?![a-z])/i],
  [3, "Bachelor's", /\b(?:bachelor'?s?|b\.s\.|bsc|b\.sc\.?|b\.a\.|b\.eng\.?|beng|b\.tech|btech|undergraduate degree|4-year degree|four-year degree)(?![a-z])|\bbs\b(?=\s+(?:in|degree|,))|\bba\b(?=\s+(?:in|degree))/i],
  [2, 'Associate', /\b(?:associate'?s? degree|a\.a\.s?\.?)(?![a-z])/i],
  [1, 'High school', /\b(?:high school|ged|secondary school diploma)(?![a-z])/i],
];

export function levelName(level) {
  return EDU_LEVELS.find(([l]) => l === level)?.[1] ?? 'None found';
}

export function requiredEducation(jdLines) {
  let req = null;
  let equivalentOk = false;
  for (const { text, mode } of jdLines) {
    if (mode === 'about') continue;
    if (/equivalent (practical |work |professional )?experience|or equivalent|degree or experience/i.test(text)) equivalentOk = true;
    for (const [level, name, re] of EDU_LEVELS) {
      if (re.test(text) && (/degree|diploma|graduate|education|ph\.?d|mba/i.test(text) || level >= 3)) {
        const preferred = mode === 'preferred';
        if (!req || (req.preferred && !preferred) || (req.preferred === preferred && level < req.level)) req = { level, name, preferred };
      }
    }
  }
  return req ? { ...req, equivalentOk } : null;
}

export function resumeEducation(resume) {
  const text = resume.hasSection('education') ? resume.sectionText(['education', 'certifications']) : resume.lines.map((l) => l.raw).join('\n');
  for (const [level, name, re] of EDU_LEVELS) if (re.test(text)) return { level, name };
  return { level: 0, name: 'None found' };
}
