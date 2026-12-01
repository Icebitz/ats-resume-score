import { analyze } from './analyze.js';
import { SAMPLE_JD, SAMPLE_RESUME } from './sample.js';
import { BULLET_ISSUES } from './recommend.js';
import { escapeHtml as esc, wordCount } from './text.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
const MAMMOTH = 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js';
const STORE_KEY = 'resume-score:v1';

const $ = (sel) => document.querySelector(sel);
const els = {
  resume: $('#resume'), jd: $('#jd'), run: $('#run'), sample: $('#sample'), clear: $('#clear'), file: $('#resume-file'),
  fileStatus: $('#file-status'), error: $('#error'), results: $('#results'), resumeCount: $('#resume-count'), jdCount: $('#jd-count'),
};

// ------------------------------------------------------------------ helpers

const toneFor = (score) => (score >= 75 ? 'good' : score >= 50 ? 'fair' : 'weak');
const riskTone = (v) => (v < 0.34 ? 'low' : v < 0.67 ? 'mid' : 'high');

function meter(value, tone, { label, scale = null, small = false, ticks = [25, 50, 75] } = {}) {
  return `
    <div class="meter${small ? ' meter-sm' : ''}" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}" aria-label="${esc(label || '')}">
      <div class="meter-track">
        <div class="meter-fill ${tone}" data-value="${value}"></div>
        ${ticks.map((t) => `<span class="meter-tick" style="left:${t}%"></span>`).join('')}
      </div>
      ${scale ? `<div class="meter-scale">${scale.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
    </div>`;
}

function animateMeters(root) {
  const fills = root.querySelectorAll('.meter-fill[data-value]');
  fills.forEach((el) => { el.style.transition = 'none'; el.style.width = '0'; });
  void root.offsetWidth;
  requestAnimationFrame(() => {
    fills.forEach((el) => { el.style.transition = ''; el.style.width = `${el.dataset.value}%`; });
  });
}

function countUp(el, target, suffix = '') {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = target + suffix; return; }
  const start = performance.now();
  const duration = 1100;
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = Math.round(target * eased) + suffix;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const chip = (text, status, note = '') =>
  `<span class="chip ${status}"><span class="mark">${{ matched: '\u2713', missing: '\u2715', partial: '~' }[status] || ''}</span>${esc(text)}${note ? `<span class="note">${esc(note)}</span>` : ''}</span>`;

// ------------------------------------------------------------------ rendering

function renderScorecard({ ats, ai, advice }) {
  $('#ats-block').innerHTML = `
    <p class="score-label">ATS match score</p>
    <div class="score-line"><span class="score-num" id="ats-num">0</span><span class="score-of">/ 100</span></div>
    <p class="verdict ${ats.band.key}">${esc(ats.band.label)}</p>
    ${meter(ats.total, ats.band.key, { label: 'ATS match score', scale: ['0', '25', '50', '75', '100'] })}
    <p class="score-sub">Weighted across eight factors. Aim for 75 or higher before applying.</p>`;

  const aiKnown = ai.aiScore != null;
  $('#ai-block').innerHTML = `
    <p class="score-label">AI-writing likelihood</p>
    <div class="score-line"><span class="score-num" id="ai-num">${aiKnown ? '0' : '\u2014'}</span><span class="score-of">${aiKnown ? '%' : ''}</span></div>
    <p class="verdict ${ai.verdict.key}">${esc(ai.verdict.label)}</p>
    ${meter(aiKnown ? ai.aiScore : 0, ai.verdict.key, { label: 'AI-writing likelihood', scale: ['Human', '', 'Mixed', '', 'AI'] })}
    <p class="score-sub">Six style signals across ${ai.unitCount} sentences. A pattern check, not proof of authorship.</p>`;

  const hard = ats.skills.filter((s) => !s.soft);
  const { required: reqY, have } = ats.experience;
  const quantified = ats.bullets.length ? Math.round((ats.bullets.filter((b) => b.metric).length / ats.bullets.length) * 100) : 0;
  const facts = [
    ['Skills matched', hard.length ? `${hard.filter((s) => s.matched).length} / ${hard.length}` : '\u2014'],
    ['Recurring terms', ats.phrases.length ? `${ats.phrases.filter((p) => p.status === 'matched').length} / ${ats.phrases.length}` : '\u2014'],
    ['Experience', `${have.years ? `${have.years} yrs` : 'unknown'}${reqY ? ` / ${reqY.years}+` : ''}`],
    ['Education', ats.education.have.name],
    ['Bullets with numbers', `${quantified}%`],
    ['Resume length', `${ats.words} words`],
    ['High-priority fixes', String(advice.items.filter((i) => i.priority === 'high').length)],
  ];
  $('#facts').innerHTML = facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');

  countUp($('#ats-num'), ats.total);
  if (aiKnown) countUp($('#ai-num'), ai.aiScore);
}

function renderBreakdown({ ats }) {
  const rows = ats.components.map((c) => {
    if (c.score == null) {
      return `<div class="row na">
        <span class="row-name">${esc(c.label)}</span><span class="row-weight">${c.weight}%</span>
        <div class="na-track"></div><span class="row-score">n/a</span>
        <p class="row-note">${esc(c.note)}. Weight redistributed.</p></div>`;
    }
    return `<div class="row">
      <span class="row-name">${esc(c.label)}</span><span class="row-weight">${c.weight}%</span>
      ${meter(c.score, toneFor(c.score), { label: c.label, small: true })}
      <span class="row-score">${c.score}</span>
      <p class="row-note">${esc(c.note)}</p></div>`;
  }).join('');

  const checks = ats.format.checks.map((c) =>
    `<li class="${c.value >= 1 ? 'pass' : c.value > 0 ? 'partial' : 'fail'}">${esc(c.label)}</li>`).join('');

  $('#panel-breakdown').innerHTML = `
    <p class="panel-intro">How the ${ats.total}/100 is built. Each factor is scored 0–100 and weighted. Factors the job description doesn't mention are left out rather than counted against you.</p>
    <div class="subsection"><div class="rows">${rows}</div></div>
    <div class="subsection">
      <h3>ATS readability checks</h3>
      <p class="hint">Whether an applicant tracking system can reliably parse your resume into fields.</p>
      <ul class="checks">${checks}</ul>
    </div>`;
}

function renderKeywords({ ats }) {
  const hard = ats.skills.filter((s) => !s.soft);
  const group = (title, desc, items) => `
    <div class="kw-group">
      <div class="kw-head"><h4>${esc(title)}</h4><p>${esc(desc)}</p></div>
      <div class="chips">${items.length ? items.join('') : '<span class="empty">None in this posting.</span>'}</div>
    </div>`;
  const skillChip = (s) => chip(s.name, s.matched ? 'matched' : 'missing', s.matched && s.onlyInSkills ? 'skills list only' : '');
  const order = (a, b) => Number(a.matched) - Number(b.matched) || b.importance - a.importance;

  $('#panel-keywords').innerHTML = `
    <div class="legend">
      ${chip('In resume', 'matched')} ${chip('Missing', 'missing')} ${chip('Words present, phrase not', 'partial')}
      <span>Sorted by importance in the posting; missing items first.</span>
    </div>
    ${group('Core skills', 'From the main body and requirements', hard.filter((s) => s.group === 'required').sort(order).map(skillChip))}
    ${group('Preferred skills', 'Nice-to-haves and bonus points', hard.filter((s) => s.group === 'preferred').sort(order).map(skillChip))}
    ${group('Soft skills', 'Show these through examples', ats.skills.filter((s) => s.soft).sort(order).map(skillChip))}
    ${group('Recurring terms', 'Other words and phrases the posting repeats', [...ats.phrases].sort((a, b) => ['missing', 'partial', 'matched'].indexOf(a.status) - ['missing', 'partial', 'matched'].indexOf(b.status)).map((p) => chip(p.phrase, p.status)))}
    ${group('Other skills on your resume', 'Not requested here; keep the ones that support this role', ats.extraSkills.map((n) => chip(n, 'plain')))}`;
}

function renderImprove({ ats, advice }) {
  const recs = advice.items.map((r) => {
    let list = '';
    if (r.list?.length) {
      list = r.area === 'Format' || r.area === 'Humanize'
        ? `<ul class="tips">${r.list.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`
        : `<div class="chips">${r.list.map((t) => chip(t, r.area === 'Evidence' ? 'partial' : 'missing')).join('')}</div>`;
    }
    return `<li class="rec"><div>
      <div class="rec-meta"><span class="tag ${r.priority}">${r.priority}</span><span class="rec-area">${esc(r.area)}</span></div>
      <h4>${esc(r.title)}</h4><p>${esc(r.detail)}</p>${list}</div></li>`;
  }).join('');

  const weak = advice.weakBullets.map((b) => `
    <li><p class="quote">${esc(b.text)}</p>
      <div class="issue-list">${b.issues.map((i) => `<span>${esc(BULLET_ISSUES[i])}</span>`).join('')}</div></li>`).join('');

  const skillHint = advice.suggestSkill ? ` using <code>${esc(advice.suggestSkill)}</code>` : '';
  $('#panel-improve').innerHTML = `
    <p class="panel-intro">Ranked by how much each fix should move your score or a recruiter's read of your resume. Work from the top.</p>
    <div class="subsection">${recs ? `<ol class="recs">${recs}</ol>` : '<p class="empty">Nothing significant to fix. Nice work.</p>'}</div>
    <div class="subsection">
      <h3>Weakest bullets</h3>
      <p class="hint">Accomplishment lines that undersell you, worst first.</p>
      ${weak ? `<ul class="bullets">${weak}</ul>` : '<p class="empty">Your bullets look solid.</p>'}
      <div class="formula"><strong>Rewrite pattern:</strong> <code>Action verb</code> + <code>what you did</code>${skillHint} + <code>measurable result</code>.
        <br />e.g. "Cut checkout errors 38% by rebuilding form validation in React, saving support ~20 hours a month."</div>
    </div>`;
  $('#count-improve').textContent = advice.items.filter((i) => i.priority === 'high').length || '';
}

function highlight(unit) {
  let out = '';
  let pos = 0;
  const hits = [...unit.hits].sort((a, b) => a.start - b.start);
  for (const h of hits) {
    const s = h.start - unit.start;
    const e = h.end - unit.start;
    if (s < pos) continue;
    out += esc(unit.text.slice(pos, s)) + `<mark class="ai" title="${esc(h.tip)}">${esc(unit.text.slice(s, e))}</mark>`;
    pos = e;
  }
  return out + esc(unit.text.slice(pos));
}

function renderHumanize({ ai }) {
  const signals = ai.signals.filter((s) => s.weight > 0).map((s) => {
    const pct = Math.round(s.value * 100);
    return `<div class="signal">
      <span class="signal-name">${esc(s.label)}</span>
      ${meter(pct, riskTone(s.value), { label: s.label, small: true })}
      <span class="signal-val">${pct}%</span>
      <p class="signal-detail">${esc(s.detail)}</p></div>`;
  }).join('');

  const flagged = ai.flagged.map((u, i) => `
    <li>
      <div><span class="label">Your line</span><p class="orig">${highlight(u)}</p></div>
      <div><span class="label">Plainer starting point</span>${u.draft
        ? `<p class="draft" id="draft-${i}">${esc(u.draft)}<button class="btn btn-small btn-ghost copy" type="button" data-copy="draft-${i}">Copy</button></p>`
        : '<p class="no-draft">Needs a rewrite in your own words. Replace the claim with what you actually did and the result.</p>'}</div>
      <div class="issue-list">${u.issues.map((t) => `<span>${esc(t)}</span>`).join('')}</div>
    </li>`).join('');

  $('#panel-humanize').innerHTML = `
    <p class="panel-intro">${ai.aiScore == null
      ? 'There isn\'t enough sentence-level writing to judge.'
      : `Estimated <strong>${ai.aiScore}%</strong> AI-writing likelihood (${esc(ai.verdict.label)}). Higher bars mean a stronger AI-style pattern. Highlighted phrases are common in generated text; hover them for alternatives.`}</p>
    <div class="subsection"><h3>Style signals</h3><p class="hint">What the estimate is based on.</p><div>${signals}</div></div>
    <div class="subsection">
      <h3>Lines to humanize</h3>
      <p class="hint">Drafts only swap stock words for plain ones. Add a real number or detail before using them.</p>
      ${flagged ? `<ul class="flagged">${flagged}</ul>` : '<p class="empty">No lines stood out as machine-written.</p>'}
    </div>
    <div class="subsection">
      <h3>Habits that read as human</h3>
      <ul class="plain-tips">
        <li>Write each bullet the way you'd explain it to a colleague: what you did, how, and what changed.</li>
        <li>Give every bullet one concrete anchor: a number, a tool, a customer type, or a constraint you worked under.</li>
        <li>Vary the length. A six-word bullet next to a twenty-five-word one is normal for people.</li>
        <li>Prefer plain verbs (built, fixed, ran, wrote, sold, cut) and don't repeat the same opener.</li>
        <li>Delete adjectives that grade yourself ("dynamic", "passionate", "results-driven") and let the evidence do it.</li>
      </ul>
    </div>`;
  $('#count-humanize').textContent = ai.flagged.length || '';
}

function renderAnnotated(text, { ats, ai }) {
  const n = text.length;
  const mask = new Uint8Array(n);
  const tips = new Array(n);
  const paint = (s, e, bit, tip) => { for (let i = Math.max(0, s); i < Math.min(n, e); i++) { mask[i] |= bit; if (tip) tips[i] = tip; } };
  ats.resumeSkillRanges.forEach(([s, e]) => paint(s, e, 1));
  ats.bullets.filter((b) => b.issues.includes('no-metric') || b.weak).forEach((b) => paint(b.start, b.start + b.text.length, 4));
  ai.phraseRanges.forEach((p) => paint(p.start, p.end, 2, p.tip));

  let html = '';
  let i = 0;
  while (i < n) {
    let j = i + 1;
    while (j < n && mask[j] === mask[i] && tips[j] === tips[i]) j++;
    const seg = esc(text.slice(i, j));
    const m = mask[i];
    if (!m) html += seg;
    else {
      const cls = [m & 1 && 'a-skill', m & 2 && 'a-ai', m & 4 && 'a-weak'].filter(Boolean).join(' ');
      html += `<span class="${cls}"${m & 2 && tips[i] ? ` title="${esc(tips[i])}"` : ''}>${seg}</span>`;
    }
    i = j;
  }

  $('#panel-annotated').innerHTML = `
    <div class="legend">
      <span><span class="swatch s-skill"></span>Skill the job asks for</span>
      <span><span class="swatch s-ai"></span>AI-typical phrase (hover for tip)</span>
      <span><span class="swatch s-weak"></span>Bullet without a number or with a weak opener</span>
    </div>
    <div class="annotated">${html}</div>`;
}

// ------------------------------------------------------------------ tabs

const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab, focus = false) {
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
  animateMeters(document.getElementById(tab.getAttribute('aria-controls')));
}
tabs.forEach((t, idx) => {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') selectTab(tabs[(idx + 1) % tabs.length], true);
    if (e.key === 'ArrowLeft') selectTab(tabs[(idx - 1 + tabs.length) % tabs.length], true);
  });
});

// ------------------------------------------------------------------ run

function showError(msg) {
  els.error.textContent = msg;
  els.error.hidden = !msg;
}

function run() {
  const resumeText = els.resume.value.replace(/\r\n?/g, '\n');
  const jdText = els.jd.value.replace(/\r\n?/g, '\n');
  if (wordCount(resumeText) < 40) return showError('Paste your full resume first. It needs at least 40 words to score.');
  if (wordCount(jdText) < 25) return showError('Paste the full job description. It needs at least 25 words to compare against.');
  showError('');

  let result;
  try {
    result = analyze(resumeText, jdText);
  } catch (err) {
    console.error(err);
    return showError(`Something went wrong while analyzing: ${err.message}`);
  }

  renderScorecard(result);
  renderBreakdown(result);
  renderKeywords(result);
  renderImprove(result);
  renderHumanize(result);
  renderAnnotated(resumeText, result);

  els.results.hidden = false;
  animateMeters($('.scorecard'));
  selectTab(tabs[0]);
  els.results.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ------------------------------------------------------------------ files

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the document reader. Check your connection.'));
    document.head.append(s);
  });
}

async function pdfToText(file) {
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const content = await (await doc.getPage(p)).getTextContent();
    const lines = [];
    let line = '';
    for (const item of content.items) {
      line += item.str;
      if (item.hasEOL) { lines.push(line); line = ''; }
    }
    if (line) lines.push(line);
    pages.push(lines.map((l) => l.replace(/\s+$/, '')).join('\n'));
  }
  return pages.join('\n\n').replace(/\n{3,}/g, '\n\n');
}

async function docxToText(file) {
  if (!window.mammoth) await loadScript(MAMMOTH);
  const { value } = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return value.replace(/\n{3,}/g, '\n\n');
}

async function readFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'pdf') return pdfToText(file);
  if (ext === 'docx') return docxToText(file);
  if (ext === 'doc') throw new Error('Old .doc files are not supported. Save as .docx or PDF.');
  return file.text();
}

els.file.addEventListener('change', async () => {
  const file = els.file.files[0];
  if (!file) return;
  els.fileStatus.classList.remove('is-error');
  els.fileStatus.textContent = `Reading ${file.name}\u2026`;
  try {
    const text = (await readFile(file)).trim();
    if (!text) throw new Error('No text found. If this is a scanned PDF, an ATS cannot read it either; export a text-based PDF.');
    els.resume.value = text;
    els.fileStatus.textContent = `Loaded ${file.name}. Check the text below; this is roughly what an ATS sees.`;
    onInput();
  } catch (err) {
    els.fileStatus.classList.add('is-error');
    els.fileStatus.textContent = err.message;
  } finally {
    els.file.value = '';
  }
});

// ------------------------------------------------------------------ state

let saveTimer;
function onInput() {
  els.resumeCount.textContent = `${wordCount(els.resume.value)} words`;
  els.jdCount.textContent = `${wordCount(els.jd.value)} words`;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ resume: els.resume.value, jd: els.jd.value })); } catch { /* storage full or disabled */ }
  }, 300);
}

els.resume.addEventListener('input', onInput);
els.jd.addEventListener('input', onInput);
els.run.addEventListener('click', run);
els.sample.addEventListener('click', () => { els.resume.value = SAMPLE_RESUME; els.jd.value = SAMPLE_JD; onInput(); run(); });
els.clear.addEventListener('click', () => {
  els.resume.value = '';
  els.jd.value = '';
  els.results.hidden = true;
  els.fileStatus.textContent = '';
  showError('');
  onInput();
  els.resume.focus();
});
$('#print').addEventListener('click', () => window.print());
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) run(); });
document.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const src = document.getElementById(btn.dataset.copy);
  const text = src.firstChild.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; } catch { btn.textContent = 'Copy failed'; }
  setTimeout(() => { btn.textContent = 'Copy'; }, 1400);
});

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (saved) { els.resume.value = saved.resume || ''; els.jd.value = saved.jd || ''; }
} catch { /* ignore corrupt storage */ }
onInput();
