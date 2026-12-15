import { analyze } from './analyze.js';
import { layoutPdfText } from './parse.js';
import { DOWNLOAD_MODELS, FALLBACK_MODELS, fetchFreeModels, keepsFacts, localRevise, modelKind, modelState, reviseWithDownload, reviseWithModel, reviseWithRemote } from './ai-edit.js';
import { detectAi } from './ai-detect.js';
import { optimizeResume } from './optimize.js';
import { downloadBlob, paperById, resumeFilename, resumePreviewHtml, resumeThemes, resumeToDocx, resumeToPdf } from './export.js';
import { BULLET_ISSUES } from './recommend.js';
import { SAMPLE_RESUME } from './sample.js';
import { escapeHtml as esc, wordCount } from './text.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
const MAMMOTH = 'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js';
const STORE_KEY = 'resume-score:v1';

const $ = (sel) => document.querySelector(sel);
const els = {
  resume: $('#resume'), jd: $('#jd'), run: $('#score-report'), clear: $('#clear-report'), file: $('#resume-file'),
  resumeField: $('#resume-field'), fileStatus: $('#file-status'), readProgress: $('#read-progress'), readFill: $('#read-progress-fill'),
  readBar: $('#read-progress-bar'), readLabel: $('#read-progress-label'), readPct: $('#read-progress-pct'),
  error: $('#error'), results: $('#results'), resumeCount: $('#resume-count'), jdCount: $('#jd-count'),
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
    <p class="score-sub">Eight factors. A skill in a bullet counts more than the same word in a list. Aim for 75 or higher before applying.</p>`;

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
        <p class="row-note">${esc(c.note)}. Weight redistributed.</p>
        ${c.standard ? `<p class="row-standard">${esc(c.standard)}</p>` : ''}</div>`;
    }
    return `<div class="row">
      <span class="row-name">${esc(c.label)}</span><span class="row-weight">${c.weight}%</span>
      ${meter(c.score, toneFor(c.score), { label: c.label, small: true })}
      <span class="row-score">${c.score}</span>
      <p class="row-note">${esc(c.note)}</p>
      ${c.standard ? `<p class="row-standard">${esc(c.standard)}</p>` : ''}</div>`;
  }).join('');

  $('#panel-breakdown').innerHTML = `
    <p class="panel-intro">How the ${ats.total}/100 is built. Each factor is scored 0–100 against a hiring standard, then weighted. A factor the job description never mentions is left out.</p>
    <div class="subsection"><div class="rows">${rows}</div></div>`;
}

function renderReadability({ ats }) {
  const passed = ats.format.checks.filter((c) => c.value >= 1).length;
  const checks = ats.format.checks.map((c) => {
    const state = c.value >= 1 ? 'pass' : c.value > 0 ? 'partial' : 'fail';
    const tip = state === 'pass' ? '' : `<p class="check-tip">${esc(c.tip)}</p>`;
    return `<li class="${state}"><span>${esc(c.label)}</span>${tip}</li>`;
  }).join('');
  $('#panel-readability').innerHTML = `
    <p class="panel-intro">${passed} of ${ats.format.checks.length} checks passed. These cover what a parser can read and what a recruiter expects to find in a conventional resume: contact details, a short summary, headings, dates, and bullets.</p>
    <ul class="checks">${checks}</ul>`;
}

function renderKeywords({ ats }) {
  const hard = ats.skills.filter((s) => !s.soft);
  const group = (title, desc, items) => `
    <div class="kw-group">
      <div class="kw-head"><h4>${esc(title)}</h4><p>${esc(desc)}</p></div>
      <div class="chips">${items.length ? items.join('') : '<span class="empty">None in this posting.</span>'}</div>
    </div>`;
  const evidenceNote = { list: 'skills list only', context: 'summary only', other: 'not in experience' };
  const skillChip = (s) => chip(s.name, s.matched ? 'matched' : 'missing', evidenceNote[s.evidence] || '');
  const order = (a, b) => Number(a.matched) - Number(b.matched) || b.importance - a.importance;

  $('#panel-keywords').innerHTML = `
    <div class="legend">
      ${chip('In resume', 'matched')} ${chip('Missing', 'missing')} ${chip('Words present, phrase not', 'partial')}
      <span>Sorted by importance in the posting; missing items first.</span>
    </div>
    ${group('Core skills', 'From the main body and requirements', hard.filter((s) => s.group === 'required').sort(order).map(skillChip))}
    ${group('Preferred skills', 'Nice-to-haves and bonus points', hard.filter((s) => s.group === 'preferred').sort(order).map(skillChip))}
    ${group('Soft skills', 'Show these through examples', ats.skills.filter((s) => s.soft).sort(order).map(skillChip))}
    ${group('Recurring terms', 'Other words and phrases the posting repeats. Full credit when they appear in the summary or in bullets.', [...ats.phrases].sort((a, b) => ['missing', 'partial', 'matched'].indexOf(a.status) - ['missing', 'partial', 'matched'].indexOf(b.status)).map((p) => chip(p.phrase, p.status, p.placement === 'aside' ? 'not in experience' : '')))}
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
    <p class="panel-intro">Ranked by how much each fix should move your score or a recruiter's read of your resume. Work from the top, or <button type="button" class="btn btn-small btn-accent" id="raise-inline">open Raise</button> for a tailored draft.</p>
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

const reportTabs = [...document.querySelectorAll('#report-tabs [role="tab"]')];
const stepTabs = [...document.querySelectorAll('#steps [role="tab"]')];

function selectTab(tab, focus = false) {
  reportTabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
  animateMeters(document.getElementById(tab.getAttribute('aria-controls')));
}
reportTabs.forEach((t, idx) => {
  t.addEventListener('click', () => selectTab(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') selectTab(reportTabs[(idx + 1) % reportTabs.length], true);
    if (e.key === 'ArrowLeft') selectTab(reportTabs[(idx - 1 + reportTabs.length) % reportTabs.length], true);
  });
});

const raiseTabs = [...document.querySelectorAll('#raise-tabs [role="tab"]')];

function selectRaiseTab(tab, focus = false) {
  raiseTabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
  else if (tab.id === 'raise-tab-edit') $('#opt-preview')?.focus();
}
raiseTabs.forEach((t, idx) => {
  t.addEventListener('click', () => selectRaiseTab(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') selectRaiseTab(raiseTabs[(idx + 1) % raiseTabs.length], true);
    if (e.key === 'ArrowLeft') selectRaiseTab(raiseTabs[(idx - 1 + raiseTabs.length) % raiseTabs.length], true);
  });
});

const aiTabs = [...document.querySelectorAll('#ai-tabs [role="tab"]')];

function selectAiTab(tab, focus = false) {
  aiTabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
  else if (tab.id === 'ai-tab-prompt') $('#ai-prompt')?.focus();
}
aiTabs.forEach((t, idx) => {
  t.addEventListener('click', () => selectAiTab(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') selectAiTab(aiTabs[(idx + 1) % aiTabs.length], true);
    if (e.key === 'ArrowLeft') selectAiTab(aiTabs[(idx - 1 + aiTabs.length) % aiTabs.length], true);
  });
});

function selectStep(tab, focus = false) {
  stepTabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
  });
  if (focus) tab.focus();
  if (tab.id === 'step-tab-raise' || tab.id === 'step-tab-ai') openRaise();
  else if (tab.id === 'step-tab-template') paintTemplate();
  else if (tab.id === 'step-tab-score' && !applyingScore) {
    adoptEditedDraft();
    const { resume, jd } = inputsText();
    if ((!lastResult || lastResult.resume !== resume || lastResult.jd !== jd) && !enoughText(resume, jd)) scoreEditedResume();
  }
}
stepTabs.forEach((t, idx) => {
  t.addEventListener('click', () => selectStep(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') selectStep(stepTabs[(idx + 1) % stepTabs.length], true);
    if (e.key === 'ArrowLeft') selectStep(stepTabs[(idx - 1 + stepTabs.length) % stepTabs.length], true);
  });
});

// ------------------------------------------------------------------ tailor

let tailor = null;
let lastResult = null;
const GROUP_LABEL = { required: 'Required', preferred: 'Preferred', soft: 'Soft skill' };

// Hiding a textarea to show the preview can drop the latest edit in the browser.
// `typedValue` keeps the text from the last keystroke or file load.
const typedValue = new WeakMap();
let resumeEditedAt = 0;
let draftEditedAt = 0;
let applyingScore = false;

function writeField(area, value) {
  if (!area) return;
  area.value = value;
  typedValue.set(area, value);
  if (area === els.resume) resumeEditedAt = Date.now();
  if (area === els.resume || area === els.jd) paintCounts();
}

function rememberField(area) {
  if (!area) return;
  // Hiding the resume textarea for the preview can clear its value. Keep the stored text.
  if ((area.hidden || area.hasAttribute('hidden')) && typedValue.has(area)) return;
  typedValue.set(area, area.value);
}

function paintCounts() {
  if (els.resumeCount) els.resumeCount.textContent = `${wordCount(readField(els.resume))} words`;
  if (els.jdCount) els.jdCount.textContent = `${wordCount(readField(els.jd))} words`;
}

function readField(area) {
  if (!area) return '';
  const typed = typedValue.get(area);
  if (typed == null) return area.value;
  if (document.activeElement === area) {
    typedValue.set(area, area.value);
    return area.value;
  }
  if (area.value !== typed) area.value = typed;
  return typed;
}

function inputsText() {
  return {
    resume: readField(els.resume).replace(/\r\n?/g, '\n'),
    jd: readField(els.jd).replace(/\r\n?/g, '\n'),
  };
}

function adoptEditedDraft() {
  const draft = $('#opt-preview');
  if (!draft || !tailor?.report) return;
  const text = readField(draft).replace(/\r\n?/g, '\n');
  const generated = String(tailor.report.text || '').replace(/\r\n?/g, '\n');
  if (!text.trim() || text === generated || draftEditedAt <= resumeEditedAt) return;
  if (readField(els.resume).replace(/\r\n?/g, '\n') === text) return;
  writeField(els.resume, text);
  onInput();
}

function enoughText(resumeText, jdText) {
  if (wordCount(resumeText) < 40) return 'Paste your full resume first. It needs at least 40 words to score.';
  if (wordCount(jdText) < 25) return 'Paste the full job description. It needs at least 25 words to compare against.';
  return '';
}

function showRaiseEmpty() {
  $('#raise-empty').hidden = false;
  $('#raise-settings').hidden = true;
  $('#raise-output-empty').hidden = false;
  $('#raise-output').hidden = true;
  paintAiPreview();
  paintTemplate();
}

function offerGroups(offers) {
  const groups = [['add', 'Add'], ['update', 'Update'], ['remove', 'Remove']];
  return groups.map(([action, label]) => {
    const items = offers.filter((o) => o.action === action);
    const body = items.length
      ? items.map((o) => `<label class="offer">
          <input type="checkbox" name="raise-offer" value="${esc(o.id)}"${o.applied ? ' checked' : ''} />
          <span>
            <b>${esc(o.title)}</b>
            ${o.before ? `<p class="quote">${esc(o.before)}</p>` : ''}
            ${o.after ? `<p class="after-line">${esc(o.after)}</p>` : ''}
            ${o.note ? `<p class="hint">${esc(o.note)}</p>` : ''}
          </span>
        </label>`).join('')
      : '<p class="empty">None for this resume.</p>';
    return `<div class="offer-group"><h3>${label}</h3>${body}</div>`;
  }).join('');
}

function paintTailor(aiBefore) {
  if (aiBefore) tailor.aiBefore = aiBefore;
  const previous = readField($('#opt-preview')).replace(/\r\n?/g, '\n');
  const previousSuggestion = String(tailor.report?.text || '').replace(/\r\n?/g, '\n');
  const keepManual = Boolean(previous.trim()) && Boolean(previousSuggestion) && previous !== previousSuggestion;
  const options = { includeSkills: [...tailor.include] };
  if (tailor.accept) options.accept = [...tailor.accept];
  const report = optimizeResume(tailor.resume, tailor.jd, options);
  tailor.report = report;
  const aiAfter = detectAi(report.text);
  const gain = report.after.total - report.before.total;
  const gainText = report.reverted
    ? 'Score unchanged. The rewrite would have lowered it, so this is your original resume.'
    : gain > 0
      ? `Up ${gain} point${gain === 1 ? '' : 's'} on this checker.`
      : 'The score did not move. The remaining gap is skills this resume never shows.';
  const checked = tailor.include.size
    ? ` ${tailor.include.size} checked skill${tailor.include.size === 1 ? '' : 's'} added to the Skills list only.`
    : '';
  const aiNote = tailor.aiBefore?.aiScore != null && aiAfter.aiScore != null
    ? `AI-writing likelihood ${tailor.aiBefore.aiScore}% → ${aiAfter.aiScore}%.`
    : '';
  const deltas = report.before.components.map((c) => {
    const next = report.after.components.find((x) => x.key === c.key);
    if (c.score == null || next?.score == null || c.score === next.score) return '';
    const diff = next.score - c.score;
    return `<li><span>${esc(c.label)}</span><b class="${diff > 0 ? 'up' : 'down'}">${c.score} → ${next.score} (${diff > 0 ? '+' : ''}${diff})</b></li>`;
  }).join('');
  const gaps = report.gaps.filter((g) => !g.added || tailor.include.has(g.name));
  const gapHtml = gaps.length
    ? `<div class="gap-list">${gaps.map((g) => `<label class="gap"><input type="checkbox" name="gap-skill" value="${esc(g.name)}"${tailor.include.has(g.name) ? ' checked' : ''} />${esc(g.name)} <small>${esc(GROUP_LABEL[g.group] || g.group)}</small></label>`).join('')}</div>`
    : '<p class="empty">Every skill this posting names is already in the draft.</p>';
  const scored = lastResult?.result;
  const hard = scored ? scored.ats.skills.filter((s) => !s.soft) : [];
  const matched = hard.filter((s) => s.matched).length;

  $('#raise-reported').innerHTML = `
    <div class="reported-row"><span class="score-label">ATS match</span><span class="reported-num">${report.before.total}</span></div>
    <div class="reported-row"><span class="score-label">AI-writing</span><span class="reported-num">${scored?.ai.aiScore == null ? '\u2014' : `${scored.ai.aiScore}%`}</span></div>
    <div class="reported-row"><span class="score-label">Skills matched</span><span class="reported-num">${hard.length ? `${matched} / ${hard.length}` : '\u2014'}</span></div>`;
  $('#raise-gaps').innerHTML = gapHtml;
  $('#raise-deltas').innerHTML = deltas ? `<ul class="deltas">${deltas}</ul>` : '';
  $('#raise-edits').innerHTML = `
    <div class="subsection">
      <h3>Ways to raise the score</h3>
      <p class="hint">Check an add, update, or remove. The suggestion rebuilds from your resume. Manual edits stay in Edit until you use the suggestion. Employers, dates, degrees, and numbers stay as written.</p>
      ${offerGroups(report.offers || [])}
    </div>`;
  if (!keepManual) {
    writeField($('#opt-preview'), report.text);
    draftEditedAt = 0;
  }
  const showing = readField($('#opt-preview')).replace(/\r\n?/g, '\n');
  const manual = keepManual && showing !== String(report.text || '').replace(/\r\n?/g, '\n');
  tailor.gainText = gainText;
  tailor.checkedNote = checked;
  tailor.aiNote = aiNote;
  paintDraftScore(showing, { manual });
  paintSheets();
  $('#raise-empty').hidden = true;
  $('#raise-settings').hidden = false;
  $('#raise-output-empty').hidden = true;
  $('#raise-output').hidden = false;
}

// ------------------------------------------------------------------ run

function showError(msg) {
  els.error.textContent = msg;
  els.error.hidden = !msg;
}

function computeScore() {
  const { resume: resumeText, jd: jdText } = inputsText();
  const problem = enoughText(resumeText, jdText);
  if (problem) return showError(problem);
  showError('');

  let result;
  try {
    result = analyze(resumeText, jdText);
  } catch (err) {
    console.error(err);
    showError(`Something went wrong while analyzing: ${err.message}`);
    return false;
  }

  renderScorecard(result);
  renderBreakdown(result);
  renderKeywords(result);
  renderImprove(result);
  renderHumanize(result);
  renderAnnotated(resumeText, result);
  renderReadability(result);

  els.results.hidden = false;
  $('#results-empty').hidden = true;
  const raiseBtn = $('#raise-report');
  if (raiseBtn) raiseBtn.hidden = false;
  selectTab(reportTabs[0]);
  animateMeters($('.scorecard'));
  if (!tailor || tailor.resume !== resumeText || tailor.jd !== jdText) {
    tailor = null;
    showRaiseEmpty();
  }
  lastResult = { resume: resumeText, jd: jdText, result };
  return true;
}

function scoreEditedResume() {
  if (applyingScore) return false;
  applyingScore = true;
  try {
    adoptEditedDraft();
    return !!computeScore();
  } finally {
    applyingScore = false;
  }
}

function run() {
  if (!scoreEditedResume()) return;
  selectStep($('#step-tab-score'));
  els.results.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function openRaise() {
  const { resume: resumeText, jd: jdText } = inputsText();
  if (enoughText(resumeText, jdText)) {
    showRaiseEmpty();
    return;
  }
  if (!lastResult || lastResult.resume !== resumeText || lastResult.jd !== jdText) {
    if (!computeScore()) {
      showRaiseEmpty();
      return;
    }
  }
  const same = tailor && tailor.resume === resumeText && tailor.jd === jdText && tailor.report;
  if (same) return;
  tailor = { resume: resumeText, jd: jdText, include: new Set() };
  try {
    paintTailor(lastResult.result.ai);
  } catch (err) {
    console.error(err);
    showRaiseEmpty();
    showError(`Something went wrong while tailoring: ${err.message}`);
  }
}

function raise() {
  const { resume: resumeText, jd: jdText } = inputsText();
  const problem = enoughText(resumeText, jdText);
  if (problem) {
    showError(problem);
    selectStep($('#step-tab-score'));
    return;
  }
  selectStep($('#step-tab-raise'));
}

// ------------------------------------------------------------------ files

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Could not load the document reader. Check your connection.'));
    document.head.append(s);
  });
}

// The PDF reader is large. Start it before the file dialog so the upload itself is not waiting on the network.
let pdfjsReady;
function loadPdfjs() {
  if (!pdfjsReady) {
    pdfjsReady = import(PDFJS).then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      return pdfjs;
    }).catch((err) => {
      pdfjsReady = null;
      throw err;
    });
  }
  return pdfjsReady;
}

let mammothReady;
function loadMammoth() {
  if (window.mammoth) return Promise.resolve();
  mammothReady ??= loadScript(MAMMOTH).catch((err) => {
    mammothReady = null;
    throw err;
  });
  return mammothReady;
}

function prefetchReaders() {
  loadPdfjs().catch(() => {});
  loadMammoth().catch(() => {});
}

function readArrayBuffer(file, onRatio) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => { if (e.lengthComputable && e.total) onRatio(e.loaded / e.total); };
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Could not read that file.'));
    reader.readAsArrayBuffer(file);
  });
}

function readAsText(file, onRatio) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = (e) => { if (e.lengthComputable && e.total) onRatio(e.loaded / e.total); };
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Could not read that file.'));
    reader.readAsText(file);
  });
}

function itemsToText(items) {
  return layoutPdfText(items);
}

async function pdfToText(file, onProgress) {
  onProgress(0.02, 'Loading PDF reader…');
  const pdfjs = await loadPdfjs();
  onProgress(0.08, 'Reading file…');
  const data = await readArrayBuffer(file, (ratio) => onProgress(0.08 + ratio * 0.17, 'Reading file…'));
  onProgress(0.28, 'Opening PDF…');
  // Fonts are only needed to draw the page. Skipping them is the main speedup for text extraction.
  const doc = await pdfjs.getDocument({
    data,
    disableFontFace: true,
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    isEvalSupported: false,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
  const n = doc.numPages;
  const pages = new Array(n);
  let cursor = 0;
  let done = 0;
  try {
    const workers = Math.min(4, n);
    async function takePage() {
      while (cursor < n) {
        const index = cursor++;
        const page = await doc.getPage(index + 1);
        const content = await page.getTextContent({ includeMarkedContent: false });
        pages[index] = itemsToText(content.items);
        page.cleanup();
        done += 1;
        onProgress(0.3 + (done / n) * 0.7, n > 1 ? `Reading page ${done} of ${n}…` : 'Reading page…');
      }
    }
    await Promise.all(Array.from({ length: workers }, takePage));
    return pages.join('\n\n').replace(/\n{3,}/g, '\n\n');
  } finally {
    await doc.destroy().catch(() => {});
  }
}

async function docxToText(file, onProgress) {
  onProgress(0.05, 'Loading Word reader…');
  await loadMammoth();
  onProgress(0.25, 'Reading file…');
  const data = await readArrayBuffer(file, (ratio) => onProgress(0.25 + ratio * 0.4, 'Reading file…'));
  onProgress(0.75, 'Extracting text…');
  const { value } = await window.mammoth.extractRawText({ arrayBuffer: data });
  onProgress(1, 'Extracting text…');
  return value.replace(/\n{3,}/g, '\n\n');
}

async function readFile(file, onProgress) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'pdf') return pdfToText(file, onProgress);
  if (ext === 'docx') return docxToText(file, onProgress);
  if (ext === 'doc') throw new Error('Old .doc files are not supported. Save as .docx or PDF.');
  onProgress(0.15, 'Reading file…');
  const text = await readAsText(file, (ratio) => onProgress(0.15 + ratio * 0.85, 'Reading file…'));
  onProgress(1, 'Reading file…');
  return text;
}

function setReadProgress(fraction, message) {
  const pct = Math.max(0, Math.min(100, Math.round(fraction * 100)));
  els.readProgress.hidden = false;
  els.readFill.style.width = `${pct}%`;
  els.readBar.setAttribute('aria-valuenow', String(pct));
  els.readPct.textContent = `${pct}%`;
  if (message) {
    els.readLabel.textContent = message;
    els.fileStatus.textContent = message;
  }
}

function clearReadProgress() {
  els.readProgress.hidden = true;
  els.readFill.style.width = '0';
  els.readBar.setAttribute('aria-valuenow', '0');
  els.readPct.textContent = '0%';
}

async function loadResumeFromFile(file) {
  if (!file) return;
  els.fileStatus.classList.remove('is-error');
  els.resumeField.classList.add('is-reading');
  els.file.disabled = true;
  setReadProgress(0, `Reading ${file.name}…`);
  try {
    const text = (await readFile(file, setReadProgress)).trim();
    if (!text) throw new Error('No text found. If this is a scanned PDF, an ATS cannot read it either; export a text-based PDF.');
    placeResume(text, `Loaded ${file.name}. Check the preview below; this is roughly what an ATS sees.`);
  } catch (err) {
    els.fileStatus.classList.add('is-error');
    els.fileStatus.textContent = err.message;
  } finally {
    els.resumeField.classList.remove('is-reading');
    els.file.disabled = false;
    els.file.value = '';
    clearReadProgress();
  }
}

function placeResume(text, status) {
  writeField(els.resume, text);
  tailor = null;
  draftEditedAt = 0;
  lastResult = null;
  els.results.hidden = true;
  $('#results-empty').hidden = false;
  showRaiseEmpty();
  els.fileStatus.classList.remove('is-error');
  els.fileStatus.textContent = status;
  setSurfaceMode(els.resume, 'preview');
  onInput();
}

els.file.addEventListener('change', () => loadResumeFromFile(els.file.files[0]));

els.resumeField.addEventListener('dragenter', (e) => {
  e.preventDefault();
  els.resumeField.classList.add('is-drop');
});
els.resumeField.addEventListener('dragover', (e) => e.preventDefault());
els.resumeField.addEventListener('dragleave', (e) => {
  if (els.resumeField.contains(e.relatedTarget)) return;
  els.resumeField.classList.remove('is-drop');
});
els.resumeField.addEventListener('drop', (e) => {
  e.preventDefault();
  els.resumeField.classList.remove('is-drop');
  const file = e.dataTransfer?.files?.[0];
  if (file) {
    loadResumeFromFile(file);
    return;
  }
  const text = e.dataTransfer?.getData('text/plain')?.trim();
  if (text) placeResume(text, 'Dropped text loaded. Check the preview below; this is roughly what an ATS sees.');
});

const uploadLabel = document.querySelector('label[for="resume-file"]');
uploadLabel?.addEventListener('pointerenter', prefetchReaders, { once: true });
uploadLabel?.addEventListener('focus', prefetchReaders, { once: true });
if ('requestIdleCallback' in window) requestIdleCallback(() => prefetchReaders());
else setTimeout(prefetchReaders, 300);

// ------------------------------------------------------------------ state

let saveTimer;
const TEMPLATE_KEY = 'resume-score:template';
let themeId = 'classic';
try {
  const savedTemplate = localStorage.getItem(TEMPLATE_KEY);
  if (savedTemplate && resumeThemes().some((theme) => theme.id === savedTemplate)) themeId = savedTemplate;
} catch { /* storage disabled */ }

function currentTheme() {
  return themeId;
}

const PHOTO_KEY = 'resume-score:photo';
let photoUrl = '';
try {
  const savedPhoto = localStorage.getItem(PHOTO_KEY) || '';
  if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(savedPhoto)) photoUrl = savedPhoto;
} catch { /* storage disabled */ }

const paintedHtml = new WeakMap();

const PAPER_KEY = 'resume-score:paper';
let paperId = 'letter';
try {
  const savedPaper = localStorage.getItem(PAPER_KEY);
  if (paperById(savedPaper).id === savedPaper) paperId = savedPaper;
} catch { /* storage disabled */ }

function applyPaper(id) {
  const paper = paperById(id);
  paperId = paper.id;
  document.documentElement.setAttribute('data-paper', paper.id);
  const select = $('#paper-size');
  if (select && select.value !== paper.id) select.value = paper.id;
  try { localStorage.setItem(PAPER_KEY, paper.id); } catch { /* storage disabled */ }
  const format = $('#raise-format');
  if (format && format.textContent.startsWith('Format:')) {
    const theme = resumeThemes().find((item) => item.id === currentTheme());
    if (theme) format.textContent = `Format: ${theme.label} · ${paper.label}`;
  }
  relayoutPreviews();
}
applyPaper(paperId);
$('#paper-size')?.addEventListener('change', () => applyPaper($('#paper-size').value));

function themeHasPhoto(id = themeId) {
  return Boolean(resumeThemes().find((theme) => theme.id === id)?.photo);
}

function paintPhotoControl() {
  const show = themeHasPhoto();
  const btn = $('#photo-upload');
  const remove = $('#photo-remove');
  if (btn) {
    btn.hidden = !show;
    btn.textContent = photoUrl ? 'Change photo' : 'Upload photo';
  }
  if (remove) remove.hidden = !show || !photoUrl;
}

function selectTheme(id) {
  if (!resumeThemes().some((theme) => theme.id === id)) return;
  themeId = id;
  try { localStorage.setItem(TEMPLATE_KEY, id); } catch { /* storage disabled */ }
  for (const card of document.querySelectorAll('.template-card')) {
    const on = card.dataset.theme === id;
    card.setAttribute('aria-checked', on ? 'true' : 'false');
    card.tabIndex = on ? 0 : -1;
  }
  paintPhotoControl();
  paintSheets();
}

function fitPhoto(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blobUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(blobUrl);
      if (!img.width || !img.height) { reject(new Error('empty image')); return; }
      const size = 256;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const scale = Math.max(size / img.width, size / img.height);
      const sw = size / scale;
      const sh = size / scale;
      canvas.getContext('2d').drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, 0, 0, size, size);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(blobUrl);
      reject(new Error('unreadable image'));
    };
    img.src = blobUrl;
  });
}

$('#photo-file')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file || !file.type.startsWith('image/')) return;
  try { photoUrl = await fitPhoto(file); } catch { return; }
  try { localStorage.setItem(PHOTO_KEY, photoUrl); } catch { /* quota or storage disabled */ }
  paintPhotoControl();
  paintSheets();
  paintTemplateThumbs();
});
$('#photo-remove')?.addEventListener('click', () => {
  photoUrl = '';
  try { localStorage.removeItem(PHOTO_KEY); } catch { /* storage disabled */ }
  paintPhotoControl();
  paintSheets();
  paintTemplateThumbs();
});
paintPhotoControl();

function pageBoxHeight() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;height:var(--page-h);width:0;';
  document.body.appendChild(probe);
  const height = probe.offsetHeight;
  probe.remove();
  return height;
}

function clearPageStyle(sheet) {
  sheet.style.zoom = '';
  sheet.style.height = '';
  sheet.style.minHeight = '';
  sheet.style.maxHeight = '';
  sheet.style.overflow = '';
}

function paginatePreview(wrap) {
  const sheet = wrap?.querySelector(':scope > .sheet');
  if (!sheet || wrap.closest('.template-thumb')) return;
  const pageHeight = pageBoxHeight();
  if (!pageHeight) return;
  const sandbox = document.createElement('div');
  sandbox.className = 'sheet-wrap sheet-measure';
  const themeClass = sheet.className;
  try {
    sandbox.appendChild(sheet);
    document.body.appendChild(sandbox);
    sheet.style.zoom = '1';
    sheet.style.height = 'auto';
    sheet.style.minHeight = '0';
    sheet.style.maxHeight = 'none';
    sheet.style.overflow = 'visible';
    const main = sheet.querySelector('.sheet-main');
    const blocks = main ? [...main.children] : [];
    if (!main || !blocks.length || sheet.scrollHeight <= pageHeight + 1) {
      clearPageStyle(sheet);
      return;
    }
    for (const block of blocks) block.remove();
    let currentMain = main;
    const pages = [sheet];
    const openPage = () => {
      const page = document.createElement('div');
      page.className = `${themeClass} is-continued`;
      page.style.zoom = '1';
      page.style.height = 'auto';
      page.style.minHeight = '0';
      page.style.maxHeight = 'none';
      if (themeClass.includes('sheet-rail') || themeClass.includes('sheet-ledger')) {
        const bar = sheet.querySelector('.sheet-rail-bar');
        if (bar) page.appendChild(bar.cloneNode(true));
      }
      const body = document.createElement('div');
      body.className = 'sheet-main';
      page.appendChild(body);
      sandbox.appendChild(page);
      pages.push(page);
      currentMain = body;
    };
    for (const block of blocks) {
      if (!currentMain.childElementCount && block.classList.contains('sheet-gap')) continue;
      currentMain.appendChild(block);
      const page = currentMain.parentElement;
      if (page.scrollHeight <= pageHeight + 1 || currentMain.childElementCount === 1) continue;
      block.remove();
      const carry = [block];
      const prev = currentMain.lastElementChild;
      if (prev?.classList.contains('sheet-heading')) {
        prev.remove();
        carry.unshift(prev);
      }
      openPage();
      for (const node of carry) {
        if (!currentMain.childElementCount && node.classList.contains('sheet-gap')) continue;
        currentMain.appendChild(node);
      }
    }
    if (pages.length < 2) {
      clearPageStyle(sheet);
      return;
    }
    for (const page of pages) {
      clearPageStyle(page);
      page.classList.add('is-paged');
    }
  } finally {
    if (sandbox.childNodes.length) wrap.replaceChildren(...sandbox.childNodes);
    sandbox.remove();
  }
}

function showPreview(wrap, html) {
  if (!wrap) return;
  if (paintedHtml.get(wrap) === html) return;
  paintedHtml.set(wrap, html);
  wrap.innerHTML = html;
  paginatePreview(wrap);
}

function relayoutPreviews() {
  document.querySelectorAll('.sheet-wrap').forEach((wrap) => {
    if (wrap.classList.contains('sheet-measure')) return;
    const html = paintedHtml.get(wrap);
    if (!html) return;
    wrap.innerHTML = html;
    paginatePreview(wrap);
  });
}

function paintPreview(sheet, text) {
  showPreview(sheet, text.trim() ? resumePreviewHtml(text, currentTheme(), photoUrl) : '');
}

function raisedDraftReady() {
  const draft = readField($('#opt-preview'));
  const current = inputsText();
  return Boolean(
    tailor?.report
    && draft.trim()
    && tailor.resume === current.resume
    && tailor.jd === current.jd
    && !enoughText(current.resume, current.jd),
  );
}

function paintTemplate() {
  const empty = $('#template-empty');
  const output = $('#template-output');
  if (!empty || !output) return;
  empty.hidden = true;
  output.hidden = false;
  paintPreview($('#template-preview'), SAMPLE_RESUME);
}

function paintAiPreview() {
  const empty = $('#ai-output-empty');
  const output = $('#ai-output');
  if (!empty || !output) return;
  const text = readField($('#opt-preview'));
  const ready = raisedDraftReady();
  empty.hidden = ready;
  output.hidden = !ready;
  if (ready) paintPreview($('#ai-preview-sheet'), text);
}

const surfaceMode = new WeakMap();

function paintSheet(area, sheet, editBtn) {
  if (!area || !sheet) return;
  const has = readField(area).trim().length > 0;
  let mode = surfaceMode.get(area);
  if (!has) mode = 'edit';
  else if (mode !== 'edit' && mode !== 'preview') mode = document.activeElement === area ? 'edit' : 'preview';
  const editing = mode === 'edit';
  if (editing) {
    const value = area.value;
    sheet.hidden = true;
    area.hidden = false;
    if (area.value !== value) area.value = value;
  } else {
    const value = readField(area);
    showPreview(sheet, value.trim() ? resumePreviewHtml(value, currentTheme(), photoUrl) : '');
    sheet.hidden = false;
    area.hidden = true;
    if (area.value !== value) area.value = value;
    queueMicrotask(() => {
      if (document.activeElement !== area && area.value !== value) area.value = value;
    });
  }
  if (editBtn) {
    editBtn.hidden = !has;
    editBtn.textContent = editing ? 'Show preview' : 'Edit text';
  }
}

function paintEditMeta() {
  const count = $('#edit-count');
  if (count) count.textContent = `${wordCount(readField($('#opt-preview')))} words`;
}

function paintDraftScore(text, { manual = false } = {}) {
  if (!tailor?.report) return;
  let next;
  try { next = analyze(text, tailor.jd); } catch { return; }
  const gain = next.ats.total - tailor.report.before.total;
  const after = $('#opt-after');
  const note = $('#opt-gain');
  if (after) after.textContent = String(manual ? next.ats.total : tailor.report.after.total);
  if (note) {
    if (!manual) note.textContent = `${tailor.gainText || ''}${tailor.checkedNote || ''}`;
    else if (gain > 0) note.textContent = `Up ${gain} point${gain === 1 ? '' : 's'} on this checker, including your edits.`;
    else note.textContent = `This draft scores ${next.ats.total} after your edits.`;
  }
  const aiEl = $('#opt-ai');
  if (aiEl) {
    if (manual && tailor.aiBefore?.aiScore != null) {
      const aiAfter = detectAi(text);
      aiEl.hidden = aiAfter.aiScore == null;
      aiEl.textContent = aiAfter.aiScore == null ? '' : `AI-writing likelihood ${tailor.aiBefore.aiScore}% → ${aiAfter.aiScore}%.`;
    } else {
      aiEl.hidden = !tailor.aiNote;
      aiEl.textContent = tailor.aiNote || '';
    }
  }
  const banner = $('#edit-banner');
  if (banner) banner.hidden = !manual;
  const status = $('#opt-status');
  if (status) status.textContent = manual ? 'Preview shows your edits. Use the suggestion to replace them.' : '';
  paintEditMeta();
}

function paintDraftPreview() {
  const area = $('#opt-preview');
  const sheet = $('#opt-preview-sheet');
  if (!sheet) return;
  const value = readField(area);
  showPreview(sheet, value.trim() ? resumePreviewHtml(value, currentTheme(), photoUrl) : '');
  paintEditMeta();
}

function paintSheets() {
  paintSheet(els.resume, $('#resume-preview'), $('#edit-resume'));
  paintDraftPreview();
  const format = $('#raise-format');
  if (format) {
    const theme = resumeThemes().find((item) => item.id === currentTheme());
    format.textContent = theme ? `Format: ${theme.label} · ${paperById(paperId).label}` : '';
  }
  paintTemplate();
  paintAiPreview();
}

function setSurfaceMode(area, mode) {
  surfaceMode.set(area, mode);
  if (mode === 'preview' && document.activeElement === area) area.blur();
  paintSheets();
  if (mode === 'edit' && area.value.trim() && document.activeElement !== area) area.focus();
}

function onInput() {
  const before = typedValue.get(els.resume);
  rememberField(els.resume);
  rememberField(els.jd);
  if (els.resume.value !== before && !(els.resume.hidden || els.resume.hasAttribute('hidden'))) resumeEditedAt = Date.now();
  paintCounts();
  paintSheets();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ resume: readField(els.resume), jd: readField(els.jd) })); } catch { /* storage full or disabled */ }
  }, 300);
}

els.resume.addEventListener('input', onInput);
els.jd.addEventListener('input', onInput);
els.run.addEventListener('click', () => run());
els.clear.addEventListener('click', () => {
  const raiseBtn = $('#raise-report');
  if (raiseBtn) raiseBtn.hidden = true;
  writeField(els.resume, '');
  writeField(els.jd, '');
  draftEditedAt = 0;
  els.results.hidden = true;
  $('#results-empty').hidden = false;
  lastResult = null;
  tailor = null;
  showRaiseEmpty();
  selectStep($('#step-tab-score'));
  els.fileStatus.textContent = '';
  els.fileStatus.classList.remove('is-error');
  clearReadProgress();
  showError('');
  onInput();
  setSurfaceMode(els.resume, 'edit');
  els.resume.focus();
});
$('#goto-score').addEventListener('click', () => selectStep($('#step-tab-score')));
$('#ai-goto-score')?.addEventListener('click', () => selectStep($('#step-tab-score')));
$('#ai-goto-raise')?.addEventListener('click', () => selectStep($('#step-tab-raise')));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !$('#step-score').hidden && e.target.id !== 'ai-prompt') run();
});
function bindResumeSurface(area, editBtn) {
  let gesture = false;
  let blurring = false;
  const endGesture = () => setTimeout(() => { gesture = false; }, 0);
  const toggle = () => {
    const editing = !(area.hidden || area.hasAttribute('hidden'));
    setSurfaceMode(area, editing ? 'preview' : 'edit');
  };
  area?.addEventListener('focus', () => {
    if (surfaceMode.get(area) === 'preview') {
      if (!blurring) {
        blurring = true;
        area.blur();
        blurring = false;
      }
      return;
    }
    if (surfaceMode.get(area) === 'edit') return;
    surfaceMode.set(area, 'edit');
    paintSheets();
  });
  area?.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement === area || document.activeElement === editBtn) return;
      if (surfaceMode.get(area) === 'preview') return;
      surfaceMode.set(area, 'preview');
      paintSheets();
    }, 0);
  });
  editBtn?.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    gesture = true;
    toggle();
  });
  editBtn?.addEventListener('pointerup', endGesture);
  editBtn?.addEventListener('pointercancel', endGesture);
  editBtn?.addEventListener('click', (e) => {
    if (gesture) {
      e.preventDefault();
      endGesture();
      return;
    }
    toggle();
  });
}
bindResumeSurface(els.resume, $('#edit-resume'));

document.addEventListener('change', (e) => {
  if (!tailor) return;
  if (e.target.name === 'raise-offer') {
    const id = e.target.value;
    if (id.startsWith('confirmed:')) {
      const name = id.slice('confirmed:'.length);
      if (e.target.checked) tailor.include.add(name);
      else tailor.include.delete(name);
    } else {
      const offers = tailor.report?.offers || [];
      const set = new Set(tailor.accept || offers.filter((o) => o.applied).map((o) => o.id));
      if (e.target.checked) set.add(id);
      else set.delete(id);
      tailor.accept = set;
    }
    paintTailor();
    return;
  }
  if (e.target.name !== 'gap-skill') return;
  if (e.target.checked) tailor.include.add(e.target.value);
  else tailor.include.delete(e.target.value);
  paintTailor();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'opt-preview' || !tailor?.report) return;
  rememberField(e.target);
  draftEditedAt = Date.now();
  const manual = e.target.value.replace(/\r\n?/g, '\n') !== String(tailor.report.text || '').replace(/\r\n?/g, '\n');
  paintDraftScore(e.target.value, { manual });
  paintDraftPreview();
  paintAiPreview();
});
$('#use-suggestion')?.addEventListener('click', () => {
  if (!tailor?.report) return;
  writeField($('#opt-preview'), tailor.report.text);
  draftEditedAt = 0;
  paintDraftScore(tailor.report.text, { manual: false });
  paintDraftPreview();
  paintAiPreview();
});
document.addEventListener('click', async (e) => {
  if (e.target.closest('#raise-report, #raise-inline')) { raise(); return; }
  if (e.target.closest('#use-optimized')) {
    const text = readField($('#opt-preview'));
    if (!text) return;
    writeField(els.resume, text);
    onInput();
    run();
    return;
  }
  const saveBtn = e.target.closest('#save-docx, #save-pdf');
  if (saveBtn) {
    const text = $('#opt-preview')?.value || '';
    if (!text.trim()) return;
    const kind = saveBtn.id === 'save-docx' ? 'docx' : 'pdf';
    const label = saveBtn.textContent;
    try {
      const blob = kind === 'docx' ? resumeToDocx(text, currentTheme(), paperId) : resumeToPdf(text, currentTheme(), paperId);
      downloadBlob(blob, resumeFilename(text, kind));
      saveBtn.textContent = 'Saved';
    } catch (err) {
      console.error(err);
      showError(`Could not save the resume: ${err.message}`);
      return;
    }
    setTimeout(() => { saveBtn.textContent = label; }, 1400);
    return;
  }
  if (e.target.closest('#copy-optimized')) {
    const btn = e.target.closest('#copy-optimized');
    const text = $('#opt-preview')?.value || '';
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; } catch { btn.textContent = 'Copy failed'; }
    setTimeout(() => { btn.textContent = 'Copy'; }, 1400);
    return;
  }
  const btn = e.target.closest('[data-copy]');
  if (!btn) return;
  const src = document.getElementById(btn.dataset.copy);
  const text = src.firstChild.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; } catch { btn.textContent = 'Copy failed'; }
  setTimeout(() => { btn.textContent = 'Copy'; }, 1400);
});

function buildTemplates() {
  const list = $('#template-list');
  if (!list) return;
  for (const theme of resumeThemes()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'template-card';
    btn.dataset.theme = theme.id;
    btn.setAttribute('role', 'radio');
    const on = theme.id === themeId;
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
    btn.tabIndex = on ? 0 : -1;
    const thumb = document.createElement('div');
    thumb.className = 'template-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    const clip = document.createElement('div');
    clip.className = 'template-thumb-clip';
    const page = document.createElement('div');
    page.className = 'template-thumb-page';
    page.innerHTML = resumePreviewHtml(SAMPLE_RESUME, theme.id, photoUrl);
    clip.append(page);
    thumb.append(clip);
    const copy = document.createElement('span');
    copy.className = 'template-card-copy';
    const name = document.createElement('span');
    name.className = 'template-card-name';
    name.textContent = theme.label;
    const blurb = document.createElement('span');
    blurb.className = 'template-card-blurb';
    blurb.textContent = theme.blurb || '';
    copy.append(name, blurb);
    btn.append(thumb, copy);
    btn.addEventListener('click', () => selectTheme(theme.id));
    list.append(btn);
  }
  list.addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(e.key)) return;
    const themes = resumeThemes();
    const idx = Math.max(0, themes.findIndex((theme) => theme.id === themeId));
    const card = list.querySelector('.template-card');
    const cols = card ? Math.max(1, Math.round(list.clientWidth / card.getBoundingClientRect().width)) : 1;
    const step = e.key === 'ArrowDown' || e.key === 'ArrowUp' ? cols : 1;
    const dir = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
    const next = (idx + dir * step + themes.length * step) % themes.length;
    e.preventDefault();
    selectTheme(themes[next].id);
    list.querySelector(`[data-theme="${CSS.escape(themes[next].id)}"]`)?.focus();
  });
}
function paintTemplateThumbs() {
  for (const page of document.querySelectorAll('.template-thumb-page')) {
    const id = page.closest('[data-theme]')?.dataset.theme;
    if (id) page.innerHTML = resumePreviewHtml(SAMPLE_RESUME, id, photoUrl);
  }
}
buildTemplates();

function scoreDraft(text) {
  writeField($('#opt-preview'), text);
  draftEditedAt = Date.now();
  $('#opt-preview').dispatchEvent(new Event('input', { bubbles: true }));
}

const AI_MODEL_KEY = 'resume-score:ai-model';
const AI_KEY_KEY = 'resume-score:openrouter-key';

function selectedModel() {
  const select = $('#ai-model');
  if (!select) return 'local';
  const option = select.options[select.selectedIndex];
  return option?.value || select.value || 'local';
}

function contextLabel(n) {
  if (!n) return '';
  if (n >= 1000000) return `${Math.round(n / 100000) / 10}M context`;
  return `${Math.round(n / 1000)}k context`;
}

function paintModelNote() {
  const kind = modelKind(selectedModel());
  const keyField = $('#ai-key-field');
  if (keyField) keyField.hidden = kind !== 'remote';
  const note = $('#ai-model-note');
  if (!note) return;
  if (kind === 'builtin') note.textContent = 'The built-in editor runs in this browser. The resume is not sent anywhere.';
  else if (kind === 'device') note.textContent = 'Uses the free model built into this browser, when it has one. The resume is not sent anywhere.';
  else if (kind === 'download') note.textContent = 'This model downloads once into this browser, then runs here. The resume is not sent anywhere. The first run needs WebGPU and can take several minutes.';
  else note.textContent = 'This free model runs at OpenRouter. The resume and job description are sent there with your key. Scoring still stays in this browser.';
}

function fillModels(models) {
  const select = $('#ai-model');
  if (!select) return;
  const saved = (() => { try { return localStorage.getItem(AI_MODEL_KEY) || ''; } catch { return ''; } })();
  const current = selectedModel() || saved || 'local';
  select.replaceChildren();
  const local = document.createElement('optgroup');
  local.label = 'On this device';
  for (const [value, label] of [['local', 'Built-in editor'], ['device', 'On-device model']]) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    local.append(opt);
  }
  const download = document.createElement('optgroup');
  download.label = 'Download to this browser';
  for (const model of DOWNLOAD_MODELS) {
    const opt = document.createElement('option');
    opt.value = `mlc:${model.id}`;
    opt.textContent = `${model.label} · ${model.size}`;
    download.append(opt);
  }
  const remote = document.createElement('optgroup');
  remote.label = 'Free models';
  for (const model of models) {
    const opt = document.createElement('option');
    opt.value = model.id;
    opt.textContent = model.context ? `${model.label} · ${contextLabel(model.context)}` : model.label;
    remote.append(opt);
  }
  select.append(local, download, remote);
  const pick = [...select.options].some((opt) => opt.value === current) ? current : 'local';
  for (const opt of select.options) opt.selected = opt.value === pick;
  paintModelNote();
}

async function loadModels() {
  fillModels(FALLBACK_MODELS);
  try {
    fillModels(await fetchFreeModels());
  } catch {
    const status = $('#ai-model-status');
    if (status && !status.textContent) status.textContent = 'Showing the saved free-model list. The live list did not load.';
  }
}

function appendChat(role, text) {
  const thread = $('#ai-thread');
  if (!thread) return null;
  const el = document.createElement('div');
  el.className = `ai-msg ai-msg-${role === 'user' ? 'user' : 'bot'}`;
  el.textContent = text;
  thread.append(el);
  thread.scrollTop = thread.scrollHeight;
  return el;
}

async function applyPrompt(instruction, { rebuild = false, chat = false } = {}) {
  const status = $('#ai-auto-status');
  let reply = null;
  const say = (text) => {
    if (!chat) {
      if (status) status.textContent = text;
      return;
    }
    if (!reply) reply = appendChat('bot', text);
    else reply.textContent = text;
    const thread = $('#ai-thread');
    if (thread) thread.scrollTop = thread.scrollHeight;
  };
  if (!tailor?.report) {
    say('Score a resume first.');
    return;
  }
  if (rebuild) {
    tailor.accept = null;
    paintTailor();
  }
  const source = readField($('#opt-preview'));
  const allowed = `${tailor.resume}\n${source}`;
  const model = selectedModel();
  const buttons = [$('#ai-auto'), $('#ai-apply')].filter(Boolean);
  buttons.forEach((btn) => { btn.disabled = true; });
  try {
  if (model === 'device') {
    say('Checking for an on-device model…');
    let state = 'unavailable';
    try { state = await modelState(); } catch { state = 'unavailable'; }
    if (state !== 'ready') {
      say('This browser has no on-device model. Choose a free model or the built-in editor.');
      return;
    }
    say('Updating with the on-device model…');
    try {
      const next = await reviseWithModel(source, tailor.jd, instruction);
      if (next && keepsFacts(allowed, next)) {
        scoreDraft(next);
        say('Updated with the on-device model. Employers, dates, and numbers stayed as written.');
        return;
      }
      say('The model draft added facts that are not on the resume, so the built-in draft was kept.');
    } catch (err) {
      console.error(err);
      say('The on-device model did not answer. The built-in draft was kept.');
    }
    return;
  }
  if (modelKind(model) === 'download') {
    const label = $('#ai-model')?.options?.[$('#ai-model').selectedIndex]?.textContent || model;
    try {
      const next = await reviseWithDownload(model.slice(4), source, tailor.jd, instruction, (text) => {
        say(text);
      });
      if (next && keepsFacts(allowed, next)) {
        scoreDraft(next);
        say(`Updated with ${label}. Employers, dates, and numbers stayed as written.`);
        return;
      }
      say('That model added facts that are not on the resume, so the draft was kept.');
    } catch (err) {
      console.error(err);
      say(err.message || 'The downloaded model did not answer.');
    }
    return;
  }
  if (model !== 'local') {
    const key = $('#ai-key')?.value.trim();
    const label = $('#ai-model')?.options?.[$('#ai-model').selectedIndex]?.textContent || model;
    if (!key) {
      say('Paste an OpenRouter key. Free models still need a free key from openrouter.ai/keys. It stays in this browser.');
      return;
    }
    say(`Updating with ${label}…`);
    try {
      const next = await reviseWithRemote(model, key, source, tailor.jd, instruction);
      if (next && keepsFacts(allowed, next)) {
        scoreDraft(next);
        say(`Updated with ${label}. Employers, dates, and numbers stayed as written.`);
        return;
      }
      say('That model added facts that are not on the resume, so the draft was kept.');
    } catch (err) {
      console.error(err);
      say(err.message || 'The model did not answer.');
    }
    return;
  }
  if (rebuild) {
    say('Auto update applied the checked add and update options with the built-in editor.');
    return;
  }
  const local = localRevise(source, instruction);
  if (local.text !== source) scoreDraft(local.text);
  say(local.notes.join(' '));
  } finally {
    buttons.forEach((btn) => { btn.disabled = false; });
  }
}

$('#ai-auto')?.addEventListener('click', () => {
  applyPrompt('Raise the match to the job. Keep every employer, school, date, and number. Use the job’s wording only for skills the resume already shows.', { rebuild: true });
});
function sendPrompt(event) {
  event?.preventDefault();
  if ($('#ai-apply')?.disabled) return;
  const field = $('#ai-prompt');
  const instruction = field?.value.trim();
  if (!instruction) {
    appendChat('bot', 'Write what to change. You can remove a quoted line, replace a quoted phrase, or ask to shorten long bullets.');
    return;
  }
  appendChat('user', instruction);
  if (field) field.value = '';
  applyPrompt(instruction, { chat: true });
}
$('#ai-composer')?.addEventListener('submit', sendPrompt);
$('#ai-prompt')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) sendPrompt(e);
});
$('#ai-model')?.addEventListener('change', () => {
  try { localStorage.setItem(AI_MODEL_KEY, selectedModel()); } catch { /* storage disabled */ }
  paintModelNote();
});
const aiKey = $('#ai-key');
if (aiKey) {
  try { aiKey.value = localStorage.getItem(AI_KEY_KEY) || ''; } catch { /* storage disabled */ }
  aiKey.addEventListener('input', () => {
    try { localStorage.setItem(AI_KEY_KEY, aiKey.value); } catch { /* storage disabled */ }
  });
}
loadModels();

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (saved) { writeField(els.resume, saved.resume || ''); writeField(els.jd, saved.jd || ''); }
} catch { /* ignore corrupt storage */ }
onInput();
document.fonts?.ready?.then(() => relayoutPreviews());

const MODE_KEY = 'resume-score:theme';
function paintMode(mode) {
  const dark = mode === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const btn = $('#theme-mode');
  if (!btn) return;
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
  btn.setAttribute('aria-label', label);
  btn.title = label;
}
paintMode(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
$('#theme-mode')?.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(MODE_KEY, next); } catch { /* storage disabled */ }
  paintMode(next);
});
