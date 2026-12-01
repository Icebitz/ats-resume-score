import { parseResume } from './parse.js';
import { findSkills } from './skills.js';
import { normalize, splitSentences, stripBullet, wordCount, mean, stdev, ramp } from './text.js';

// Pick the replacement form that matches the inflection of the matched word.
const verb = (base, s, ed, ing) => (m) => {
  const w = m.toLowerCase();
  if (w.endsWith('ing')) return ing;
  if (w.endsWith('ed')) return ed;
  if (w.endsWith('s') && !w.endsWith('ss')) return s;
  return base;
};

// [pattern, weight, tip, replacement] — replacement: string, function, '' (delete) or null (needs a human rewrite).
const PHRASES = [
  [/\bdelv(?:e|es|ed|ing)(?: into)?\b/gi, 1, 'Say "examined" or "dug into".', verb('examine', 'examines', 'examined', 'examining')],
  [/\btapestry\b/gi, 1, 'Pure filler — remove it.', null],
  [/\b(?:a |is a |as a )?testament to\b/gi, 1, 'State the evidence directly instead.', null],
  [/\brealms?\b/gi, 1, 'Use "area" or name the field.', 'area'],
  [/\bin today'?s [\w\s-]{0,30}?(?:world|landscape|environment|market|era)\b,?/gi, 1, 'Cut the scene-setting opener.', ''],
  [/\bfast[- ]paced\b/gi, 0.6, 'Every posting says this; it adds nothing to a resume.', null],
  [/\bever[- ](?:evolving|changing)\b/gi, 1, 'Cut it.', ''],
  [/\bmultifaceted\b/gi, 1, 'Name the facets or cut it.', ''],
  [/\bunwavering\b/gi, 1, 'Cut it.', ''],
  [/\bseamless(?:ly)?\b/gi, 1, 'Say "smooth" or state the outcome, e.g. "with zero downtime".', (m) => (/ly$/i.test(m) ? 'smoothly' : 'smooth')],
  [/\bspearhead(?:s|ed|ing)?\b/gi, 0.6, 'Plain "led" or "started" reads more natural.', verb('lead', 'leads', 'led', 'leading')],
  [/\bleverag(?:e|es|ed|ing)\b/gi, 0.6, '"Used" is clearer.', verb('use', 'uses', 'used', 'using')],
  [/\butili[sz](?:e|es|ed|ing)\b/gi, 0.35, '"Used" is clearer.', verb('use', 'uses', 'used', 'using')],
  [/\borchestrat(?:e|es|ed|ing)\b/gi, 0.6, '"Coordinated" or "ran" is plainer.', verb('coordinate', 'coordinates', 'coordinated', 'coordinating')],
  [/\bchampion(?:ed|ing)\b/gi, 0.6, '"Pushed for" or "led" is plainer.', verb('push for', 'pushes for', 'pushed for', 'pushing for')],
  [/\bpioneer(?:ed|ing)\b/gi, 0.5, '"Introduced" or "was first to build" is plainer.', verb('introduce', 'introduces', 'introduced', 'introducing')],
  [/\brevolutioni[sz](?:e|es|ed|ing)\b/gi, 0.8, 'Describe what actually changed.', verb('overhaul', 'overhauls', 'overhauled', 'overhauling')],
  [/\bfoster(?:s|ed|ing)?\b/gi, 0.6, '"Built" or "encouraged" is plainer.', verb('build', 'builds', 'built', 'building')],
  [/\bcultivat(?:e|es|ed|ing)\b/gi, 0.6, '"Built" or "grew" is plainer.', verb('build', 'builds', 'built', 'building')],
  [/\bfacilitat(?:e|es|ed|ing)\b/gi, 0.35, '"Ran" or "led" is plainer.', verb('run', 'runs', 'ran', 'running')],
  [/\bstreamlin(?:e|es|ed|ing)\b/gi, 0.35, 'Fine word, but say by how much (time, steps, cost).', verb('simplify', 'simplifies', 'simplified', 'simplifying')],
  [/\bharness(?:es|ed|ing)?\b/gi, 0.8, '"Used" is plainer.', verb('use', 'uses', 'used', 'using')],
  [/\bempower(?:s|ed|ing)?\b/gi, 0.6, '"Enabled" or "trained" is plainer.', verb('enable', 'enables', 'enabled', 'enabling')],
  [/\belevat(?:e|es|ed|ing)\b/gi, 0.7, '"Improved" plus a number is stronger.', verb('improve', 'improves', 'improved', 'improving')],
  [/\bbolster(?:s|ed|ing)?\b/gi, 0.8, '"Strengthened" or "increased" plus a number.', verb('strengthen', 'strengthens', 'strengthened', 'strengthening')],
  [/\bunderscor(?:e|es|ed|ing)\b/gi, 1, '"Showed" — or just cut it.', verb('show', 'shows', 'showed', 'showing')],
  [/\bshowcas(?:e|es|ed|ing)\b/gi, 0.8, '"Showed" is plainer.', verb('show', 'shows', 'showed', 'showing')],
  [/\bnavigat(?:e|es|ed|ing)(?= (?:the )?(?:complex|complexit|challeng|ambigu|intricac))/gi, 1, 'Say what you actually handled.', verb('handle', 'handles', 'handled', 'handling')],
  [/\brobust\b/gi, 0.6, 'Name the property: reliable, fault-tolerant, well-tested?', 'reliable'],
  [/\b(?:cutting[- ]edge|state[- ]of[- ]the[- ]art)\b/gi, 0.7, 'Name the actual technology instead.', 'modern'],
  [/\bdynamic\b/gi, 0.6, 'Cut it; it describes nothing.', ''],
  [/\bsynerg(?:y|ies|istic)\b/gi, 1, 'Say "collaboration" or describe the overlap.', 'collaboration'],
  [/\bholistic(?:ally)?\b/gi, 1, 'Cut it or be specific.', ''],
  [/\binnovative\b/gi, 0.5, 'Show what was new instead of labelling it.', ''],
  [/\btransformative\b/gi, 1, 'Describe the change and its size.', ''],
  [/\bpivotal\b/gi, 1, '"Key" — or show why it mattered.', 'key'],
  [/\bmeticulous(?:ly)?\b/gi, 0.8, 'Show the care through a result instead.', (m) => (/ly$/i.test(m) ? 'carefully' : 'careful')],
  [/\badept at\b/gi, 0.6, '"Skilled at" or just show it.', 'skilled at'],
  [/\bresults?[- ](?:driven|oriented|focused)\b/gi, 0.7, 'Cut it and let a number speak.', ''],
  [/\bdetail[- ]oriented\b/gi, 0.35, 'Cut it and show evidence of the detail work.', ''],
  [/\bpassionate about\b/gi, 0.6, 'Show it with a project instead of claiming it.', null],
  [/\bproven track record(?: of)?\b/gi, 0.8, 'Replace with the record itself: numbers, outcomes.', null],
  [/\bcommitment to excellence\b/gi, 1, 'Cut it.', null],
  [/\bthrives? in\b/gi, 0.6, 'Cut it; describe the work instead.', null],
  [/\ba (?:wide|diverse|broad) (?:range|array|variety) of\b/gi, 0.6, 'Name the specific items.', ''],
  [/\b(?:drive|drives|drove|driving|deliver|delivers|delivered|delivering) (?:meaningful|significant|measurable|tangible|real) (?:impact|results|value|outcomes)\b/gi, 0.8, 'State the actual result and its size.', null],
  [/\b(?:best|world)[- ]class\b/gi, 0.7, 'Cut it.', ''],
  [/\b(?:self[- ]starter|go[- ]getter|visionary)\b/gi, 0.6, 'Cut the label; show initiative through an example.', null],
  [/\binstrumental in\b/gi, 0.8, 'Say exactly what you did.', null],
  [/\bseasoned\b/gi, 0.6, '"Experienced" or the number of years.', 'experienced'],
  [/(?:^|(?<=[.;]\s))(?:Furthermore|Moreover|Additionally),?\s*/g, 0.6, 'Essay connectors read as generated; start with the action.', ''],
  [/\bnot only\b[^.]{3,60}\bbut also\b/gi, 0.6, 'Split into two plain statements.', null],
  [/\b(?:stellar|invaluable|impactful)\b/gi, 0.6, 'Cut the adjective and show the evidence.', ''],
  [/\bkeen eye\b/gi, 0.7, 'Cut it.', null],
  [/\bactionable insights?\b/gi, 0.8, 'Say what the insight was and what changed.', 'insights'],
  [/\bparadigm\b/gi, 1, 'Cut it.', null],
  [/\b(?:competitive|digital|evolving|business|technological) landscape\b/gi, 0.8, 'Say "market" or name it.', 'market'],
  [/\bdeep[- ]dive\b/gi, 0.5, '"Analysis" is plainer.', 'analysis'],
  [/\bcomprehensive\b/gi, 0.3, '"Full" or be specific about scope.', 'full'],
  [/\bproactive(?:ly)?\b/gi, 0.35, 'Show the initiative instead.', ''],
];

const TAIL_RE = /,\s+(ensuring|resulting in|leading to|driving|enabling|fostering|showcasing|highlighting|demonstrating|contributing to|thereby|underscoring|reflecting|allowing|facilitating|culminating in|ultimately)\b/i;
const TRIAD_RE = /\b\w+(?:\s\w+){0,2},\s\w+(?:\s\w+){0,2},?\s(?:and|or)\s\w+/i;
const EMDASH_RE = /[A-Za-z)]\s?\u2014\s?[A-Za-z(]|[A-Za-z)] [\u2013-]{1,2} [A-Za-z(]/g;
const FANCY_OPENERS = new Set(`spearheaded orchestrated leveraged championed pioneered architected revolutionized cultivated fostered
facilitated streamlined elevated bolstered harnessed empowered catalyzed propelled galvanized amplified transformed
utilized drove ensured navigated optimized`.split(/\s+/));

function preserveCase(original, replacement) {
  if (!replacement) return replacement;
  return /^[A-Z]/.test(original) ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
}

/** Plain-language rewrite: swap stock phrases for simple words; leaves sentences intact otherwise. */
export function plainDraft(text) {
  let out = text;
  for (const [re, , , rep] of PHRASES) {
    if (rep == null) continue;
    out = out.replace(re, (m) => preserveCase(m, typeof rep === 'function' ? rep(m) : rep));
  }
  out = out.replace(TAIL_RE, (m, w) => (/^(resulting in|leading to)$/i.test(w) ? ', which led to' : m));
  return out
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/,\s*,/g, ',')
    // Deleting an adjective can leave "a engineer" / "an platform"; u- and h- words are ambiguous, so skip them.
    .replace(/\b([Aa]) (?=[aeioAEIO])/g, '$1n ')
    .replace(/\b([Aa])n (?=[b-df-gj-np-tv-zB-DF-GJ-NP-TV-Z])(?![uU])/g, '$1 ')
    .trim()
    .replace(/^[,;]\s*/, '')
    .replace(/^([a-z])/, (c) => c.toUpperCase());
}

function collectUnits(text) {
  const resume = parseResume(text);
  const units = [];
  for (const [section, lines] of Object.entries(resume.sections)) {
    if (section === 'skills' || section === 'header' || section === 'education' || section === 'certifications') continue;
    for (const line of lines) {
      const content = stripBullet(line.raw);
      if (wordCount(content) < 5) continue;
      if ((content.match(/,/g) || []).length >= 4 && !/[.]$/.test(content) && wordCount(content) / ((content.match(/,/g) || []).length + 1) < 3) continue; // comma lists
      const base = line.start + line.raw.indexOf(content);
      let cursor = 0;
      for (const sentence of splitSentences(content)) {
        const idx = content.indexOf(sentence, cursor);
        cursor = idx + sentence.length;
        if (wordCount(sentence) >= 4) units.push({ text: sentence, start: base + idx, section, bullet: line.raw !== content });
      }
    }
  }
  return units;
}

function analyzeUnit(unit) {
  const hits = [];
  for (const [re, weight, tip] of PHRASES) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(unit.text))) {
      if (!m[0].trim()) { re.lastIndex++; continue; }
      hits.push({ phrase: m[0].trim(), start: unit.start + m.index, end: unit.start + m.index + m[0].length, weight, tip });
    }
  }
  // Keep the longest phrase where matches overlap ("in today's fast-paced landscape" vs "fast-paced").
  hits.sort((a, b) => b.end - b.start - (a.end - a.start));
  for (let i = hits.length - 1; i >= 0; i--) {
    if (hits.some((h, j) => j < i && h.start < hits[i].end && hits[i].start < h.end)) hits.splice(i, 1);
  }
  hits.sort((a, b) => a.start - b.start);
  const words = wordCount(unit.text);
  const tail = TAIL_RE.exec(unit.text);
  const triad = TRIAD_RE.test(unit.text);
  const emdash = (unit.text.match(EMDASH_RE) || []).length;
  const specific =
    /\d/.test(unit.text) ||
    /\b[A-Z]{2,}\b/.test(unit.text) ||
    /\s[A-Z][a-z]+/.test(unit.text.replace(/^[^\s]+/, '').replace(/[.:;]\s+[A-Z]/g, ' ')) ||
    findSkills(unit.text, normalize(unit.text)).size > 0;
  const firstWord = (unit.text.match(/^[A-Za-z]+/) || [''])[0].toLowerCase();

  let score = hits.reduce((a, h) => a + h.weight, 0);
  const issues = [];
  if (hits.length) issues.push(`Stock phrasing: ${[...new Set(hits.map((h) => `"${h.phrase.toLowerCase()}"`))].join(', ')}`);
  if (tail) { score += 0.6; issues.push(`Formulaic ", ${tail[1].toLowerCase()} …" ending; end on the concrete result instead`); }
  if (!specific && words >= 10) { score += 0.4; issues.push('No numbers, names, or tools; add one concrete detail'); }
  if (emdash) { score += 0.3; issues.push('Em-dash aside; a comma or period reads more natural on a resume'); }
  if (triad) { score += 0.2; issues.push('Rule-of-three list; keep only the items that matter'); }
  return { ...unit, words, hits, tail: Boolean(tail), triad, emdash, specific, firstWord, score, issues };
}

export function detectAi(text) {
  const units = collectUnits(text).map(analyzeUnit);
  const words = Math.max(1, wordCount(units.map((u) => u.text).join(' ')));
  const n = units.length;

  const buzzWeight = units.reduce((a, u) => a + u.hits.reduce((b, h) => b + h.weight, 0), 0);
  const buzzDensity = (buzzWeight / words) * 100;
  const lengths = units.map((u) => u.words);
  const cv = lengths.length >= 5 ? stdev(lengths) / mean(lengths) : null;
  const tailRatio = n ? units.filter((u) => u.tail).length / n : 0;
  const specificRatio = n ? units.filter((u) => u.specific).length / n : 1;
  const bulletUnits = units.filter((u) => u.bullet);
  const fancyRatio = bulletUnits.length ? bulletUnits.filter((u) => FANCY_OPENERS.has(u.firstWord)).length / bulletUnits.length : 0;
  const emPer100 = (units.reduce((a, u) => a + u.emdash, 0) / words) * 100;
  const triadRatio = n ? units.filter((u) => u.triad).length / n : 0;

  const signals = [
    { key: 'buzz', label: 'AI-typical vocabulary', weight: 0.32, value: ramp(buzzDensity, 0.3, 2.5),
      detail: `${buzzDensity.toFixed(1)} weighted stock phrases per 100 words`,
      tip: 'Swap words like "spearheaded", "leveraged" and "seamless" for plain verbs and concrete outcomes.' },
    { key: 'rhythm', label: 'Uniform sentence rhythm', weight: cv == null ? 0 : 0.16, value: cv == null ? 0 : ramp(cv, 0.55, 0.22),
      detail: cv == null ? 'Too few sentences to judge' : `Length variation ${cv.toFixed(2)} (human writing is usually above 0.45)`,
      tip: 'Mix short punchy bullets with longer ones; generated text tends to make every line the same length.' },
    { key: 'tails', label: '", ensuring …" style endings', weight: 0.14, value: ramp(tailRatio, 0.05, 0.3),
      detail: `${Math.round(tailRatio * 100)}% of sentences end with a participle clause`,
      tip: 'End bullets on the measurable result, not on "ensuring", "resulting in" or "driving".' },
    { key: 'specificity', label: 'Low specificity', weight: 0.16, value: ramp(specificRatio, 0.65, 0.2),
      detail: `${Math.round(specificRatio * 100)}% of sentences contain a number, name, or tool`,
      tip: 'Anchor each bullet with a number, product, client type, or tool you actually used.' },
    { key: 'openers', label: 'Formulaic bullet openers', weight: 0.1, value: ramp(fancyRatio, 0.08, 0.35),
      detail: `${Math.round(fancyRatio * 100)}% of bullets open with an ornate verb`,
      tip: 'Use ordinary verbs (built, led, fixed, sold, wrote) and vary them.' },
    { key: 'punctuation', label: 'Em-dashes & rule-of-three lists', weight: 0.12, value: 0.5 * ramp(emPer100, 0.1, 1) + 0.5 * ramp(triadRatio, 0.05, 0.3),
      detail: `${emPer100.toFixed(1)} em-dashes per 100 words; ${Math.round(triadRatio * 100)}% of sentences use "X, Y, and Z"`,
      tip: 'Replace em-dash asides with commas or separate bullets; trim lists of three to what matters.' },
  ];

  const wsum = signals.reduce((a, s) => a + s.weight, 0);
  const aiScore = n < 3 ? null : Math.round((signals.reduce((a, s) => a + s.value * s.weight, 0) / wsum) * 100);

  let verdict;
  if (aiScore == null) verdict = { key: 'unknown', label: 'Not enough prose to judge' };
  else if (aiScore < 30) verdict = { key: 'human', label: 'Reads human-written' };
  else if (aiScore < 55) verdict = { key: 'mixed', label: 'Mixed — some AI-style patterns' };
  else verdict = { key: 'ai', label: 'Likely AI-generated' };

  const flagged = units
    .filter((u) => u.score >= 0.6)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map((u) => {
      const draft = plainDraft(u.text);
      return { ...u, draft: draft !== u.text ? draft : null };
    });

  return {
    aiScore,
    humanScore: aiScore == null ? null : 100 - aiScore,
    verdict,
    signals,
    flagged,
    unitCount: n,
    phraseRanges: units.flatMap((u) => u.hits.map((h) => ({ start: h.start, end: h.end, tip: h.tip }))),
  };
}
