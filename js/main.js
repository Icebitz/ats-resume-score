import { analyze } from './analyze.js';
import { detectAi } from './ai-detect.js';
import { optimizeResume } from './optimize.js';
import { downloadBlob, resumeFilename, resumePreviewHtml, resumeThemes, resumeToDocx, resumeToPdf } from './export.js';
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
}
raiseTabs.forEach((t, idx) => {
  t.addEventListener('click', () => selectRaiseTab(t));
  t.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') selectRaiseTab(raiseTabs[(idx + 1) % raiseTabs.length], true);
    if (e.key === 'ArrowLeft') selectRaiseTab(raiseTabs[(idx - 1 + raiseTabs.length) % raiseTabs.length], true);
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
  if (tab.id === 'step-tab-raise') openRaise();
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

function inputsText() {
  return {
    resume: els.resume.value.replace(/\r\n?/g, '\n'),
    jd: els.jd.value.replace(/\r\n?/g, '\n'),
  };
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
}

function paintTailor(aiBefore) {
  if (aiBefore) tailor.aiBefore = aiBefore;
  const report = optimizeResume(tailor.resume, tailor.jd, { includeSkills: [...tailor.include] });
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
  const edits = report.changes.length
    ? `<ul class="edits">${report.changes.map((c) => `<li>
        <span class="label">${esc(c.kind)}</span>
        <h4>${esc(c.title)}</h4>
        ${c.before ? `<p class="quote">${esc(c.before)}</p><p class="after-line">${esc(c.after || '')}</p>` : ''}
        ${c.note ? `<p class="hint">${esc(c.note)}</p>` : ''}
      </li>`).join('')}</ul>`
    : '<p class="empty">No wording changes.</p>';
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
      <h3>What changed</h3>
      <p class="hint">Read these before you use the draft. A few lines borrow the posting’s term for work you already described.</p>
      ${edits}
    </div>`;
  $('#opt-after').textContent = String(report.after.total);
  $('#opt-gain').textContent = gainText + checked;
  $('#opt-ai').textContent = aiNote;
  $('#opt-ai').hidden = !aiNote;
  $('#opt-preview').value = report.text;
  $('#opt-status').textContent = '';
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
  selectTab(reportTabs[0]);
  animateMeters($('.scorecard'));
  if (!tailor || tailor.resume !== resumeText || tailor.jd !== jdText) {
    tailor = null;
    showRaiseEmpty();
  }
  lastResult = { resume: resumeText, jd: jdText, result };
  return true;
}

function run() {
  if (!computeScore()) return;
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
  const lines = [];
  let line = '';
  for (const item of items) {
    line += item.str;
    if (item.hasEOL) { lines.push(line); line = ''; }
  }
  if (line) lines.push(line);
  return lines.map((l) => l.replace(/\s+$/, '')).join('\n');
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

els.file.addEventListener('change', async () => {
  const file = els.file.files[0];
  if (!file) return;
  els.fileStatus.classList.remove('is-error');
  els.resumeField.classList.add('is-reading');
  els.file.disabled = true;
  setReadProgress(0, `Reading ${file.name}…`);
  try {
    const text = (await readFile(file, setReadProgress)).trim();
    if (!text) throw new Error('No text found. If this is a scanned PDF, an ATS cannot read it either; export a text-based PDF.');
    els.resume.value = text;
    els.fileStatus.textContent = `Loaded ${file.name}. Check the preview below; this is roughly what an ATS sees.`;
    setSurfaceMode(els.resume, 'preview');
    onInput();
  } catch (err) {
    els.fileStatus.classList.add('is-error');
    els.fileStatus.textContent = err.message;
  } finally {
    els.resumeField.classList.remove('is-reading');
    els.file.disabled = false;
    els.file.value = '';
    clearReadProgress();
  }
});

const uploadLabel = document.querySelector('label[for="resume-file"]');
uploadLabel?.addEventListener('pointerenter', prefetchReaders, { once: true });
uploadLabel?.addEventListener('focus', prefetchReaders, { once: true });
if ('requestIdleCallback' in window) requestIdleCallback(() => prefetchReaders());
else setTimeout(prefetchReaders, 300);

// ------------------------------------------------------------------ state

let saveTimer;
function currentTheme() {
  return $('#resume-theme')?.value || $('#resume-theme-score')?.value || 'classic';
}

const surfaceMode = new WeakMap();

function paintSheet(area, sheet, editBtn) {
  if (!area || !sheet) return;
  const has = area.value.trim().length > 0;
  let mode = surfaceMode.get(area);
  if (!has) mode = 'edit';
  else if (mode !== 'edit' && mode !== 'preview') mode = document.activeElement === area ? 'edit' : 'preview';
  const editing = mode === 'edit';
  if (editing) {
    sheet.hidden = true;
    area.hidden = false;
  } else {
    sheet.innerHTML = resumePreviewHtml(area.value, currentTheme());
    sheet.hidden = false;
    area.hidden = true;
  }
  if (editBtn) {
    editBtn.hidden = !has;
    editBtn.textContent = editing ? 'Show preview' : 'Edit text';
  }
}

function paintSheets() {
  paintSheet(els.resume, $('#resume-preview'), $('#edit-resume'));
  paintSheet($('#opt-preview'), $('#opt-preview-sheet'), $('#edit-optimized'));
}

function setSurfaceMode(area, mode) {
  surfaceMode.set(area, mode);
  if (mode === 'preview' && document.activeElement === area) area.blur();
  paintSheets();
  if (mode === 'edit' && area.value.trim() && document.activeElement !== area) area.focus();
}

function onInput() {
  els.resumeCount.textContent = `${wordCount(els.resume.value)} words`;
  els.jdCount.textContent = `${wordCount(els.jd.value)} words`;
  paintSheets();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ resume: els.resume.value, jd: els.jd.value })); } catch { /* storage full or disabled */ }
  }, 300);
}

els.resume.addEventListener('input', onInput);
els.jd.addEventListener('input', onInput);
els.run.addEventListener('click', () => run());
els.sample.addEventListener('click', () => { els.resume.value = SAMPLE_RESUME; els.jd.value = SAMPLE_JD; onInput(); run(); });
els.clear.addEventListener('click', () => {
  els.resume.value = '';
  els.jd.value = '';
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
  els.resume.focus();
});
$('#goto-score').addEventListener('click', () => selectStep($('#step-tab-score')));
$('#print').addEventListener('click', () => window.print());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.id !== 'opt-preview' && $('#step-raise').hidden) run();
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
bindResumeSurface($('#opt-preview'), $('#edit-optimized'));

document.addEventListener('change', (e) => {
  if (e.target.id === 'resume-theme' || e.target.id === 'resume-theme-score') {
    const other = $(e.target.id === 'resume-theme' ? '#resume-theme-score' : '#resume-theme');
    const picked = [...e.target.options].find((opt) => opt.selected)?.value || e.target.value;
    if (other) {
      for (const opt of other.options) opt.selected = opt.value === picked;
    }
    paintSheets();
    return;
  }
  if (e.target.name !== 'gap-skill' || !tailor) return;
  if (e.target.checked) tailor.include.add(e.target.value);
  else tailor.include.delete(e.target.value);
  paintTailor();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'opt-preview' || !tailor?.report) return;
  let next;
  try { next = analyze(e.target.value, tailor.jd); } catch { return; }
  const gain = next.ats.total - tailor.report.before.total;
  const after = $('#opt-after');
  const note = $('#opt-gain');
  const status = $('#opt-status');
  if (after) after.textContent = String(next.ats.total);
  if (note) note.textContent = gain > 0 ? `Up ${gain} point${gain === 1 ? '' : 's'} on this checker, including your edits.` : `Raised resume scores ${next.ats.total} after your edits.`;
  const aiEl = $('#opt-ai');
  if (aiEl && tailor.aiBefore?.aiScore != null) {
    const aiAfter = detectAi(e.target.value);
    aiEl.hidden = aiAfter.aiScore == null;
    aiEl.textContent = aiAfter.aiScore == null ? '' : `AI-writing likelihood ${tailor.aiBefore.aiScore}% → ${aiAfter.aiScore}%.`;
  }
  if (status) status.textContent = e.target.value === tailor.report.text ? '' : 'Score updated for your edits. Checking a skill rebuilds the draft from the original resume.';
  paintSheets();
});
document.addEventListener('click', async (e) => {
  if (e.target.closest('#raise-report, #raise-inline')) { raise(); return; }
  if (e.target.closest('#use-optimized')) {
    const text = $('#opt-preview')?.value;
    if (!text) return;
    els.resume.value = text;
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
      const theme = $('#resume-theme')?.value || 'classic';
      const blob = kind === 'docx' ? resumeToDocx(text, theme) : resumeToPdf(text, theme);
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

for (const select of [$('#resume-theme'), $('#resume-theme-score')]) {
  for (const theme of resumeThemes()) {
    const opt = document.createElement('option');
    opt.value = theme.id;
    opt.textContent = theme.label;
    select.append(opt);
  }
}

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
  if (saved) { els.resume.value = saved.resume || ''; els.jd.value = saved.jd || ''; }
} catch { /* ignore corrupt storage */ }
onInput();

const MODE_KEY = 'resume-score:theme';
function paintMode(mode) {
  const dark = mode === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const btn = $('#theme-mode');
  if (!btn) return;
  btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
  btn.textContent = dark ? 'Light' : 'Dark';
  btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
}
paintMode(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
$('#theme-mode')?.addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(MODE_KEY, next); } catch { /* storage disabled */ }
  paintMode(next);
});
