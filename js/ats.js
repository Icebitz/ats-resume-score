import { findSkills } from './skills.js';
import {
  parseResume, parseJobDescription, requiredYears, resumeYears, requiredEducation, resumeEducation, titleCoreWords, levelName, roleOrder,
} from './parse.js';
import { normalize, tokenize, stem, stems, STOPWORDS, GENERIC, wordCount, clamp } from './text.js';

export const WEIGHTS = {
  hardSkills: 30,
  keywords: 15,
  softSkills: 5,
  title: 10,
  experience: 10,
  education: 5,
  impact: 10,
  format: 15,
};

const STANDARDS = {
  hardSkills: 'Full credit when an experience or project bullet shows the skill. The summary counts less. A skills-list mention alone counts half.',
  keywords: 'Recurring posting terms belong in the summary or in bullets, in the posting’s wording. A skills-list mention alone counts about half.',
  softSkills: 'Soft skills count when the resume uses those words. They carry more weight inside an accomplishment than as a label.',
  title: 'The target title belongs in the headline or the first lines of the summary. A match only on an older role counts less.',
  experience: 'Each role needs a month-and-year range. Years are the span of those dates, and overlapping jobs are counted once.',
  education: 'The degree line should name the level the posting asks for, under an Education heading.',
  impact: 'About two-thirds of bullets should include a number, and nearly all should open with an action verb. One bullet is about 8–30 words, with no “I” or “my”.',
  format: 'A parser should find a location, an email, standard headings, a 40–70 word summary, recent-role-first dates, and bullets. No tables, and no first person.',
};

const SKILL_CREDIT = { experience: 1, context: 0.75, other: 0.6, list: 0.5, missing: 0 };

const STRONG_VERBS = `achieved acquired adapted administered advised analyzed architected automated balanced boosted built calculated
captured chaired championed closed coached collaborated completed composed conceived conducted configured consolidated
constructed consulted converted coordinated created cut debugged decreased defined delivered deployed designed developed
diagnosed directed discovered doubled drafted drove earned edited eliminated enabled engineered established evaluated executed
expanded expedited extracted facilitated forecasted formulated founded generated grew guided halved headed hired identified
implemented improved increased influenced initiated innovated inspected installed instituted integrated interviewed introduced
invented investigated launched led lowered maintained managed mapped maximized measured mentored merged migrated minimized
modeled modernized monitored motivated negotiated onboarded opened operated optimized orchestrated organized outperformed
overhauled oversaw owned partnered performed piloted pioneered planned prepared presented prioritized produced programmed
promoted proposed prototyped published raised ran rebuilt recruited redesigned reduced refactored reengineered remodeled replaced
reported researched resolved restructured revamped reviewed revitalized saved scaled scheduled secured selected served shaped
shipped simplified slashed solved spearheaded standardized started steered streamlined strengthened structured supervised
surpassed synthesized taught tested tracked trained transformed translated tripled troubleshot tuned unified upgraded validated
won wrote`.split(/\s+/);
const STRONG_STEMS = new Set(STRONG_VERBS.flatMap((v) => [stem(v), v]));
['lead', 'build', 'design', 'develop', 'manage', 'own', 'drive', 'ship', 'create', 'launch', 'run', 'write', 'grow', 'cut', 'mentor'].forEach((v) => STRONG_STEMS.add(stem(v)));

export const WEAK_OPENERS = /^(responsible for|helped|help with|assisted|assist(ed)? with|worked on|working on|involved in|participated in|tasked with|duties (included|include)|in charge of|handled|was|were|did|tried|contributed to|took part in|exposure to|familiar with)\b/i;
const METRIC_RE = /\d|%|\$|€|£|¥|\b(doubled|tripled|halved|twice|tenfold)\b/i;
const PASSIVE_RE = /\b(was|were|been|being|is|are|got)\s+(\w+ed|built|made|done|given|taken|led|run|written|chosen)\b/i;

export function analyzeBullet(text) {
  const words = wordCount(text);
  const first = (text.match(/^[A-Za-z]+/) || [''])[0].toLowerCase();
  const issues = [];
  const weak = WEAK_OPENERS.test(text);
  const strong = !weak && (STRONG_STEMS.has(first) || STRONG_STEMS.has(stem(first)));
  const metric = METRIC_RE.test(text);
  if (!metric) issues.push('no-metric');
  if (weak) issues.push('weak-opener');
  else if (!strong) issues.push('no-action-verb');
  if (PASSIVE_RE.test(text)) issues.push('passive');
  if (words > 30) issues.push('too-long');
  if (words < 8) issues.push('too-short');
  if (/\b(I|I'm|I've|I'd|me|my|mine)\b/.test(text)) issues.push('first-person');
  return { text, words, metric, strong, weak, issues };
}

export function band(score) {
  if (score >= 80) return { key: 'strong', label: 'Strong match' };
  if (score >= 65) return { key: 'good', label: 'Good match' };
  if (score >= 50) return { key: 'fair', label: 'Fair match' };
  return { key: 'weak', label: 'Weak match' };
}

// ------------------------------------------------------------------ JD terms

function jdSkills(jd) {
  const acc = new Map();
  for (const line of jd.lines) {
    const found = findSkills(line.text, normalize(line.text));
    for (const [name, { skill, ranges }] of found) {
      const cur = acc.get(name) || { name, skill, count: 0, maxWeight: 0, modes: new Set(), matchedText: [] };
      cur.count += ranges.length;
      cur.maxWeight = Math.max(cur.maxWeight, line.weight);
      cur.modes.add(line.mode);
      ranges.forEach(([s, e]) => cur.matchedText.push(normalize(line.text.slice(s, e))));
      acc.set(name, cur);
    }
  }
  const out = [];
  for (const s of acc.values()) {
    const onlyAbout = s.modes.size === 1 && s.modes.has('about');
    if (onlyAbout && s.count < 2) continue;
    const group = s.maxWeight >= 2 ? 'required' : 'preferred';
    let importance = s.maxWeight + Math.min(2, (s.count - 1) * 0.5);
    if (s.skill.soft) importance *= 0.5;
    out.push({ name: s.name, cat: s.skill.cat, soft: s.skill.soft, group, importance, jdCount: s.count, matchedText: s.matchedText });
  }
  return out.sort((a, b) => b.importance - a.importance);
}

const TOKEN_ORIG_RE = /[A-Za-z0-9][A-Za-z0-9+#]*(?:\.[A-Za-z0-9]+)*/g;

function keyPhrases(jd, skillStems) {
  const uni = new Map();
  const bi = new Map();
  const capitalized = new Map();
  const usable = (t) => t.length > 2 && !STOPWORDS.has(t) && !/^\d/.test(t) && !GENERIC.has(t);

  for (const line of jd.lines) {
    if (line.heading || line.weight <= 0.25) continue;
    for (const chunk of line.text.split(/[,;:()[\]/!?]|\.(?:\s|$)|\s[-–—]\s|\s(?:and|or|&)\s/)) {
      const orig = chunk.match(TOKEN_ORIG_RE) || [];
      const toks = orig.map((t) => t.toLowerCase());
      toks.forEach((t, i) => {
        if (!usable(t)) return;
        const st = stem(t);
        const isCap = i > 0 && /^[A-Z][a-z]/.test(orig[i]);
        const c = capitalized.get(st) || { cap: 0, total: 0 };
        c.total++;
        if (isCap) c.cap++;
        capitalized.set(st, c);

        const u = uni.get(st) || { phrase: t, stems: [st], score: 0, count: 0 };
        u.score += line.weight;
        u.count++;
        uni.set(st, u);

        const next = toks[i + 1];
        if (next && usable(next)) {
          const key = `${st} ${stem(next)}`;
          const b = bi.get(key) || { phrase: `${t} ${next}`, stems: [st, stem(next)], score: 0, count: 0 };
          b.score += line.weight;
          b.count++;
          bi.set(key, b);
        }
      });
    }
  }

  const isProperNoun = (st) => {
    const c = capitalized.get(st);
    return c && c.total >= 2 && c.cap / c.total >= 0.8;
  };
  const coveredBySkill = (p) => p.stems.every((s) => skillStems.has(s));

  const bigrams = [...bi.values()]
    .filter((b) => (b.count >= 2 || b.score >= 3) && !coveredBySkill(b) && !b.stems.some(isProperNoun))
    .filter((b) => b.count >= 2 || !b.stems.some((s) => skillStems.has(s)))
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, 8);
  const inBigram = new Set(bigrams.flatMap((b) => b.stems));
  const unigrams = [...uni.values()]
    .filter((u) => u.count >= 2 && u.score >= 4 && u.phrase.length >= 4 && !coveredBySkill(u) && !inBigram.has(u.stems[0]) && !isProperNoun(u.stems[0]))
    .sort((a, b) => b.score - a.score || b.count - a.count)
    .slice(0, 8);

  return [...bigrams, ...unigrams]
    .sort((a, b) => b.score - a.score)
    .slice(0, 14)
    .map((p) => ({ ...p, importance: Math.min(6, p.score) }));
}

function matchPhrase(phrase, resumeStems, resumeSet) {
  if (phrase.stems.length === 1) return resumeSet.has(phrase.stems[0]) ? 'matched' : 'missing';
  const [a, b] = phrase.stems;
  for (let i = 0; i < resumeStems.length; i++) {
    if (resumeStems[i] !== a && resumeStems[i] !== b) continue;
    const other = resumeStems[i] === a ? b : a;
    for (let j = Math.max(0, i - 3); j <= Math.min(resumeStems.length - 1, i + 3); j++) {
      if (j !== i && resumeStems[j] === other) return 'matched';
    }
  }
  return resumeSet.has(a) && resumeSet.has(b) ? 'partial' : 'missing';
}

// ------------------------------------------------------------------ Components

function sectionAt(resume, offset) {
  for (const [key, lines] of Object.entries(resume.sections)) {
    for (const l of lines) if (offset >= l.start && offset < l.start + l.raw.length + 1) return key;
  }
  return 'header';
}

function skillEvidence(sections) {
  const keys = [...sections];
  if (!keys.length) return 'missing';
  if (keys.some((k) => k === 'experience' || k === 'projects')) return 'experience';
  if (keys.some((k) => k === 'summary' || k === 'header')) return 'context';
  if (keys.every((k) => k === 'skills')) return 'list';
  return 'other';
}

function hasPhone(text) {
  const cleaned = text
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/\b(?:[a-z0-9-]+\.)*(?:linkedin|github|behance|dribbble)\.[a-z]{2,}(?:\/\S*)?/gi, ' ')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, ' ');
  const candidates = cleaned.match(/\+?\d[\d\s().-]{6,}\d/g) || [];
  return candidates.some((raw) => {
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 15) return false;
    if (/^(?:19|20)\d{2}(?:19|20)\d{2}$/.test(digits)) return false;
    if (/^\d{8,9}$/.test(raw.trim())) return false;
    return true;
  });
}

function formatChecks(text, resume, words, now) {
  const checks = [];
  const add = (label, value, weight, tip) => checks.push({ label, value: clamp(value), weight, tip });
  const header = resume.sectionText(['header']);
  add('Email address', /[\w.+-]+@[\w-]+\.[\w.]+/.test(text) ? 1 : 0, 2, 'Put an email address in the header so the ATS can create a contact record.');
  add('Phone number', hasPhone(text) ? 1 : 0, 1.5, 'Add a phone number to the header.');
  add('City or region', (/\b[A-Z][a-zA-Z.'-]+,\s*(?:[A-Z]{2}|[A-Z][a-z]{2,})\b/.test(header) || /\bremote\b/i.test(header)) ? 1 : 0, 0.75, 'Put a city and region, or “Remote”, in the header. Recruiters filter on location.');
  add('LinkedIn or portfolio link', /linkedin\.com|github\.com|behance\.net|dribbble\.com|https?:\/\/|www\./i.test(text) ? 1 : 0, 0.5, 'A LinkedIn or portfolio URL helps recruiters verify your work.');
  add('"Experience" section heading', resume.hasSection('experience') ? 1 : 0, 2, 'Use a plain "Experience" or "Work Experience" heading; creative headings confuse parsers.');
  add('"Education" section heading', resume.hasSection('education') ? 1 : 0, 1.5, 'Add an "Education" heading, even if it is short.');
  add('"Skills" section heading', resume.hasSection('skills') ? 1 : 0, 1.5, 'Add a "Skills" section listing tools and technologies by their standard names.');
  const summaryWords = wordCount(resume.sectionText(['summary']));
  const summaryScore = !resume.hasSection('summary') ? 0 : summaryWords >= 40 && summaryWords <= 70 ? 1 : summaryWords >= 25 && summaryWords <= 100 ? 0.6 : 0.3;
  add(
    `Summary: ${summaryWords} words (40–70 ideal)`,
    summaryScore,
    1.25,
    !resume.hasSection('summary')
      ? 'Add a Summary heading with 40–70 words that name the target title and the work you have done.'
      : summaryWords < 40
        ? 'The summary is thin. Use 40–70 words: target title, scope, and one or two concrete results.'
        : 'The summary is long. Keep it to 40–70 words so the title and proof stay at the top.',
  );
  const explicitBullets = resume.bullets.filter((b) => b.explicit).length;
  add('Bullet points for achievements', explicitBullets >= 4 ? 1 : explicitBullets / 4, 1, 'Write accomplishments as bullet points, not paragraphs.');
  const yrs = resumeYears(resume);
  add('Employment dates', yrs.rangesFound > 0 ? 1 : 0, 1, 'Give each role a date range such as "Mar 2021 – Present".');
  const lengthScore = words >= 400 && words <= 900 ? 1 : words >= 250 && words <= 1200 ? 0.6 : 0.25;
  add(`Length: ${words} words (400–900 ideal)`, lengthScore, 1.5, words < 400 ? 'The resume is thin; add relevant accomplishments.' : 'Trim older or less relevant content to keep it focused.');
  const pipeLines = text.split('\n').filter((l) => (l.match(/\|/g) || []).length >= 2 || /\t.+\t/.test(l)).length;
  add('No table or multi-column layout', pipeLines >= 3 ? 0 : 1, 1, 'Tables and columns are often read out of order; use a single-column layout.');
  const walls = text.split('\n').filter((l) => wordCount(l) > 70).length;
  add('No dense paragraphs', walls ? 0.3 : 1, 0.5, 'Break long paragraphs into bullets of 1–2 lines.');
  const prose = resume.sectionText(['summary', 'experience', 'projects']);
  const pronouns = (prose.match(/\b(I|I'm|I've|I'd|me|my|mine|we|our|ours)\b/g) || []).length;
  add('No first-person pronouns', pronouns === 0 ? 1 : pronouns <= 2 ? 0.4 : 0, 1, 'Resumes are written without “I”, “my”, or “we”. Start each bullet with the action: “Cut”, “Built”, “Led”.');
  const order = roleOrder(resume, now);
  if (order.checked) add('Most recent role first', order.chronological ? 1 : 0, 1, 'List the current or most recent role first, then earlier roles. Reverse-chronological order is what parsers and recruiters expect.');
  const total = checks.reduce((a, c) => a + c.weight, 0);
  const score = Math.round((checks.reduce((a, c) => a + c.value * c.weight, 0) / total) * 100);
  return { score, checks };
}

// ------------------------------------------------------------------ Main

export function scoreAts(resumeText, jdText, { now = new Date() } = {}) {
  const resume = parseResume(resumeText);
  const jd = parseJobDescription(jdText);
  const resumeNorm = normalize(resumeText);
  const resumeStems = stems(resumeText);
  const resumeSet = new Set(resumeStems);
  const words = wordCount(resumeText);
  const resumeFound = findSkills(resumeText, resumeNorm);

  // Skills
  const skills = jdSkills(jd).map((s) => {
    const hit = resumeFound.get(s.name);
    const sections = hit ? new Set(hit.ranges.map(([st]) => sectionAt(resume, st))) : new Set();
    const evidence = skillEvidence(sections);
    return {
      ...s,
      matched: Boolean(hit),
      resumeCount: hit ? hit.ranges.length : 0,
      evidence,
      onlyInSkills: evidence === 'list',
    };
  });
  const hard = skills.filter((s) => !s.soft);
  const soft = skills.filter((s) => s.soft);
  const ratio = (list, value) => {
    const total = list.reduce((a, s) => a + s.importance, 0);
    return total ? list.reduce((a, s) => a + s.importance * value(s), 0) / total : null;
  };

  const skillStems = new Set(skills.flatMap((s) => s.matchedText.flatMap((t) => tokenize(t).map(stem))));
  const contextStems = stems(resume.sectionText(['header', 'summary', 'experience', 'projects']));
  const contextSet = new Set(contextStems);
  const phrases = keyPhrases(jd, skillStems).map((p) => {
    const status = matchPhrase(p, resumeStems, resumeSet);
    const inContext = status !== 'missing' && matchPhrase(p, contextStems, contextSet) !== 'missing';
    const placement = status === 'missing' ? 'missing' : inContext ? 'context' : 'aside';
    const credit = status === 'missing' ? 0 : status === 'partial' ? 0.5 : placement === 'aside' ? 0.55 : 1;
    return { ...p, status, placement, credit };
  });

  const components = [];
  const push = (key, label, score, note, extra = {}) =>
    components.push({ key, label, weight: WEIGHTS[key], score: score == null ? null : Math.round(clamp(score, 0, 100)), note, standard: STANDARDS[key], ...extra });

  const hardRatio = ratio(hard, (s) => SKILL_CREDIT[s.evidence] ?? 0);
  const evidenced = hard.filter((s) => s.evidence === 'experience').length;
  const summaryOnly = hard.filter((s) => s.evidence === 'context').length;
  const listedOnly = hard.filter((s) => s.evidence === 'list').length;
  const found = hard.filter((s) => s.matched).length;
  push('hardSkills', 'Hard skills', hardRatio == null ? null : hardRatio * 100,
    hard.length
      ? `${found} of ${hard.length} posting skills found${evidenced ? `, ${evidenced} in experience` : ''}${summaryOnly ? `, ${summaryOnly} in the summary only` : ''}${listedOnly ? `, ${listedOnly} in the skills list only` : ''}`
      : 'No recognizable tools or skills in the job description');

  const kwRatio = ratio(phrases, (p) => p.credit);
  const kwMatched = phrases.filter((p) => p.status === 'matched').length;
  const kwAside = phrases.filter((p) => p.placement === 'aside').length;
  push('keywords', 'Keywords & phrases', kwRatio == null ? null : kwRatio * 100,
    phrases.length ? `${kwMatched} of ${phrases.length} recurring job-description terms matched${kwAside ? `, ${kwAside} outside experience` : ''}` : 'No recurring terms beyond skills');

  const softRatio = ratio(soft, (s) => (s.matched ? 1 : 0));
  push('softSkills', 'Soft skills', softRatio == null ? null : softRatio * 100,
    soft.length ? `${soft.filter((s) => s.matched).length} of ${soft.length} soft skills mentioned` : 'No soft skills called out');

  // Title
  let title = null;
  if (jd.title) {
    const core = titleCoreWords(jd.title).map((w) => stem(w.toLowerCase())).filter((w) => !STOPWORDS.has(w));
    const top = stems(resume.sectionText(['header', 'summary']) + '\n' + (resume.sections.experience || []).filter((l) => !resume.bullets.some((b) => b.start >= l.start && b.start <= l.start + l.raw.length)).map((l) => l.raw).join('\n'));
    const topSet = new Set(top);
    const coreTitle = normalize(titleCoreWords(jd.title).join(' ')).replace(/[^a-z0-9+#.]+/g, ' ').trim();
    const flat = (value) => normalize(value).replace(/[^a-z0-9+#.]+/g, ' ');
    const inHeadline = coreTitle.length > 2 && flat(resume.sectionText(['header', 'summary'])).includes(coreTitle);
    const inResume = coreTitle.length > 2 && flat(resumeNorm).includes(coreTitle);
    const fracTop = core.length ? core.filter((w) => topSet.has(w)).length / core.length : 0;
    const fracAll = core.length ? core.filter((w) => resumeSet.has(w)).length / core.length : 0;
    const score = inHeadline ? 100 : inResume ? 78 : Math.max(fracTop * 85, fracAll * 55);
    title = { title: jd.title, exact: inHeadline, inHeadline, inResume, missingWords: titleCoreWords(jd.title).filter((w) => !resumeSet.has(stem(w.toLowerCase()))), score };
    push('title', 'Job title alignment', score,
      inHeadline ? `"${jd.title}" is in the headline or summary`
        : inResume ? `"${jd.title}" appears lower in the resume, not in the headline or summary`
          : `Target title "${jd.title}" is ${score >= 60 ? 'partly' : 'barely'} reflected`);
  } else {
    push('title', 'Job title alignment', null, 'Could not detect a job title in the description');
  }

  // Experience
  const req = requiredYears(jd.lines);
  const have = resumeYears(resume, now);
  let expScore = null;
  if (req) {
    if (have.years === 0) expScore = 50;
    else expScore = have.years >= req.years ? 100 : (have.years / req.years) * 100 * (req.preferred ? 1.15 : 1);
  }
  push('experience', 'Years of experience', expScore,
    req ? `${req.years}+ years ${req.preferred ? 'preferred' : 'required'}; ${have.years ? `about ${have.years} found` : 'could not determine yours'}` : 'No years requirement stated');

  // Education
  const eduReq = requiredEducation(jd.lines);
  const eduHave = resumeEducation(resume);
  let eduScore = null;
  if (eduReq) {
    if (eduHave.level >= eduReq.level) eduScore = 100;
    else if (eduHave.level === 0) eduScore = eduReq.equivalentOk || eduReq.preferred ? 60 : 25;
    else eduScore = eduReq.equivalentOk || eduReq.preferred ? 80 : 55;
  }
  push('education', 'Education', eduScore,
    eduReq ? `${eduReq.name} ${eduReq.preferred ? 'preferred' : 'requested'}; found: ${levelName(eduHave.level)}` : 'No degree requirement stated');

  // Impact
  const pool = resume.bullets.filter((b) => b.section === 'experience' || b.section === 'projects');
  const bulletPool = (pool.length ? pool : resume.bullets).map((b) => ({ ...analyzeBullet(b.text), start: b.start, section: b.section }));
  let impactScore = null;
  if (bulletPool.length) {
    const metricRatio = bulletPool.filter((b) => b.metric).length / bulletPool.length;
    const strongRatio = bulletPool.filter((b) => b.strong).length / bulletPool.length;
    const weakRatio = bulletPool.filter((b) => b.weak).length / bulletPool.length;
    impactScore = 100 * (0.5 * Math.min(1, metricRatio / 0.67) + 0.35 * Math.min(1, strongRatio / 0.85) + 0.15 * (1 - weakRatio));
    push('impact', 'Measurable impact', impactScore,
      `${Math.round(metricRatio * 100)}% of bullets include a number (about 70% is the bar), ${Math.round(strongRatio * 100)}% open with an action verb`);
  } else {
    push('impact', 'Measurable impact', 0, 'No achievement bullets detected');
  }

  // Format
  const format = formatChecks(resumeText, resume, words, now);
  push('format', 'ATS readability', format.score, `${format.checks.filter((c) => c.value >= 1).length} of ${format.checks.length} parsing checks passed`);

  const scored = components.filter((c) => c.score != null);
  const weightSum = scored.reduce((a, c) => a + c.weight, 0);
  const total = Math.round(scored.reduce((a, c) => a + c.score * c.weight, 0) / weightSum);

  // Overuse: a JD skill stuffed many times reads as keyword stuffing.
  const stuffed = skills.filter((s) => s.resumeCount >= 7).map((s) => s.name);

  return {
    total,
    band: band(total),
    components,
    skills,
    phrases,
    title,
    experience: { required: req, have },
    education: { required: eduReq, have: eduHave },
    format,
    bullets: bulletPool,
    stuffed,
    words,
    resume,
    jd,
    extraSkills: [...resumeFound.keys()].filter((n) => !skills.some((s) => s.name === n)),
    resumeSkillRanges: [...resumeFound.values()].filter((f) => skills.some((s) => s.name === f.skill.name)).flatMap((f) => f.ranges),
  };
}

