import { analyzeBullet, scoreAts } from './ats.js';
import { plainDraft } from './ai-detect.js';
import { resumeYears, sectionKey } from './parse.js';
import { findSkills } from './skills.js';
import { BULLET_RE, escapeRegExp, normalize, splitSentences, stems, wordCount } from './text.js';

/**
 * Rewrite a resume so it scores higher against one job description.
 * Employers, dates, degrees, and numbers stay as written. A skill is added
 * only when a bullet already shows that work, or when `includeSkills` lists
 * a name the user confirmed.
 */
const FLUFF_LINE = /\b(results-driven|proven track record|passionate about|cutting-edge|fast-paced|leveraging|seamless experience|dynamic professional)\b/i;

function gate(accept, id, defaultOn) {
  return accept == null ? defaultOn : accept.has(id);
}

function offerId(prefix, text) {
  let h = 0;
  const s = normalizeSpace(text).toLowerCase();
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  return `${prefix}:${h.toString(36)}`;
}

function pushOffer(offers, offer) {
  offers.push(offer);
  return offer.applied;
}

export function optimizeResume(resumeText, jdText, { includeSkills = [], accept = null, now = new Date() } = {}) {
  const source = String(resumeText || '').replace(/\r\n?/g, '\n').trim();
  const before = scoreAts(source, jdText, { now });
  const confirmed = new Set(includeSkills.filter((name) => before.skills.some((s) => s.name === name && !s.matched)));
  const chosen = accept == null ? null : new Set(accept);
  const offers = [];
  const evidenced = new Set();

  let blocks = tagLines(source);
  blocks = collectRemovals(blocks, chosen, offers);
  ensureHeading(blocks, 'experience', 'Experience', (raw) => looksLikeRole(raw) || BULLET_RE.test(raw), offers, chosen);
  ensureHeading(blocks, 'education', 'Education', (raw) => looksLikeDegree(raw), offers, chosen);
  rewriteBullets(blocks, before, evidenced, offers, chosen);
  const chosenTitleText = chosenTitle(before, headlineOf(blocks) || roleFromLine(blocks));
  const title = retitle(blocks, chosenTitleText, offers, chosen);

  const oldSummary = sectionBody(blocks, 'summary').join('\n');
  const summaryLines = buildSummary(blocks, before, title, evidenced);
  const summaryAfter = summaryLines.join('\n');
  if (summaryLines.length && summaryAfter !== oldSummary) {
    const applied = pushOffer(offers, {
      id: 'summary',
      action: oldSummary ? 'update' : 'add',
      kind: 'Summary',
      defaultOn: true,
      applied: gate(chosen, 'summary', true),
      title: oldSummary ? 'Update the summary from jobs already on the resume' : 'Add a summary from jobs already on the resume',
      before: oldSummary,
      after: summaryAfter,
      note: 'Uses your title, dates, and quantified bullets. Employers, dates, and numbers stay as written.',
    });
    if (applied) blocks = upsertSection(blocks, 'summary', 'Summary', summaryLines);
  }

  const previousSkills = sectionBody(tagLines(source), 'skills');
  const skillsBefore = previousSkills.join('\n');
  const layout = skillLayout(skillsBefore);
  const skillItems = skillList(source, blocks, before, evidenced, confirmed, title);
  const skillLines = wrapSkills(skillItems, layout);
  const skillsAfter = skillLines.join('\n');
  if (skillsAfter !== skillsBefore) {
    const added = [...evidenced];
    const applied = pushOffer(offers, {
      id: 'skills',
      action: skillsBefore ? 'update' : 'add',
      kind: 'Skills',
      defaultOn: true,
      applied: gate(chosen, 'skills', true),
      title: skillsBefore ? 'Update the skills list for this posting' : 'Add a skills list for this posting',
      before: skillsBefore,
      after: skillsAfter,
      note: added.length
        ? `Job skills you already use come first. Names added only where a bullet already shows the work: ${added.join(', ')}.`
        : 'Job skills you already use come first, under the names the posting uses.',
    });
    if (applied) blocks = upsertSection(blocks, 'skills', 'Skills', skillLines);
    else if (confirmed.size) blocks = upsertSection(blocks, 'skills', 'Skills', wrapSkills([...skillTokens(skillsBefore), ...confirmed], layout));
  }

  for (const name of confirmed) {
    pushOffer(offers, {
      id: `confirmed:${name}`,
      action: 'add',
      kind: 'Confirmed',
      defaultOn: true,
      applied: true,
      title: `Add ${name} to Skills`,
      after: name,
      note: 'You checked this skill. It is only in the Skills list, not in a bullet, because nothing on the resume shows how you used it.',
    });
  }
  const changeOrder = { Headline: 0, Section: 1, Summary: 2, Skills: 3, Confirmed: 4, Bullet: 5, Remove: 6 };
  const actionOrder = { add: 0, update: 1, remove: 2 };
  offers.sort((a, b) => actionOrder[a.action] - actionOrder[b.action] || changeOrder[a.kind] - changeOrder[b.kind]);
  const changes = offers.filter((o) => o.applied);

  const text = serialize(blocks);
  const after = scoreAts(text, jdText, { now });
  if (chosen == null && after.total < before.total) {
    return {
      text: source,
      changes: [],
      offers: offers.map((o) => ({ ...o, applied: false })),
      gaps: gapList(before, before, confirmed),
      before,
      after: before,
      reverted: true,
    };
  }

  return { text, changes, offers, gaps: gapList(before, after, confirmed), before, after, reverted: false };
}

function collectRemovals(blocks, accept, offers) {
  const kept = [];
  for (const block of blocks) {
    const line = block.raw.trim();
    const removable = !block.blank && !block.heading && block.section === 'summary' && line && !/\d/.test(line) && FLUFF_LINE.test(line);
    if (!removable) {
      kept.push(block);
      continue;
    }
    const id = offerId('remove', line);
    const applied = gate(accept, id, false);
    pushOffer(offers, {
      id,
      action: 'remove',
      kind: 'Remove',
      defaultOn: false,
      applied,
      title: 'Remove a stock summary line',
      before: line,
      after: '',
      note: 'It has no number. Leave it out if it does not describe real work.',
    });
    if (!applied) kept.push(block);
  }
  return kept;
}

// ------------------------------------------------------------------ evidence

// A missing skill may be named only when a bullet already describes that work.
const EVIDENCE = [
  {
    name: 'Web performance',
    test: /page load|load time|core web vitals|lighthouse|bundle size|code-splitting|code splitting|lazy-load|lazy loading|time to interactive|largest contentful paint|\bttfb\b|\blcp\b/i,
    note: 'Added “web performance” to the bullet that already reports a faster page.',
    apply: (b) => (/web performance/i.test(b) ? b : appendClause(b, 'improving web performance')),
  },
  {
    name: 'Design systems',
    test: /component librar/i,
    note: 'The posting says “design system” for a shared component library, which this resume already describes.',
    apply: (b) => (/design system/i.test(b) ? b : b.replace(/component library/i, 'design system and component library')),
  },
  {
    name: 'Accessibility',
    test: /screen reader|keyboard navigat|semantic html|\baria-|\baria\b/i,
    note: 'Added “accessibility” to the bullet that already describes that work.',
    apply: (b) => (/accessibility|\ba11y\b|\bwcag\b/i.test(b) ? b : appendClause(b, 'improving accessibility')),
  },
  {
    name: 'CI/CD',
    test: /\b(github actions|jenkins|circle\s?ci|buildkite|travis ci)\b/i,
    note: 'Named CI/CD next to the pipeline tool already in the bullet.',
    apply: (b) => (/ci\/cd|continuous integration|continuous delivery/i.test(b) ? b : b.replace(/\b(github actions|jenkins|circle\s?ci|buildkite|travis ci)\b/i, (m) => `${m} (CI/CD)`)),
  },
  {
    name: 'End-to-end testing',
    test: /\b(cypress|playwright|selenium)\b/i,
    note: 'Named end-to-end testing next to the test tool already in the bullet.',
    apply: (b) => (/end-to-end|\be2e\b/i.test(b) ? b : b.replace(/\b(cypress|playwright|selenium)\b/i, (m) => `${m} end-to-end testing`)),
  },
  {
    name: 'Code review',
    test: /\bpull requests?\b|\bPRs?\b/i,
    note: 'Added “code review” to the bullet that already mentions pull requests.',
    apply: (b) => (/code reviews?/i.test(b) ? b : appendClause(b, 'including code review')),
  },
  {
    name: 'Mentoring',
    test: /\b(coached|taught|teaching|onboarded (?:junior|new)|new hires)\b/i,
    note: 'Added “mentoring” to the bullet that already describes coaching or teaching.',
    apply: (b) => (/\bmentor/i.test(b) ? b : appendClause(b, 'including mentoring')),
  },
];

const GERUND_PAST = {
  fixing: 'Resolved', resolving: 'Resolved', debugging: 'Debugged', managing: 'Managed', leading: 'Led',
  building: 'Built', creating: 'Created', developing: 'Developed', designing: 'Designed', writing: 'Wrote',
  maintaining: 'Maintained', improving: 'Improved', launching: 'Launched', testing: 'Tested', shipping: 'Shipped',
  implementing: 'Implemented', handling: 'Managed', overseeing: 'Oversaw', running: 'Ran', delivering: 'Delivered',
  coordinating: 'Coordinated', planning: 'Planned', reducing: 'Reduced', increasing: 'Increased', migrating: 'Migrated',
  integrating: 'Integrated', automating: 'Automated', optimizing: 'Optimized', reviewing: 'Reviewed',
  mentoring: 'Mentored', training: 'Trained', supporting: 'Supported', helping: 'Helped', assisting: 'Assisted',
  working: 'Built', making: 'Built',
};

const WEAK_PREFIX = /^(?:(?:was|were)\s+)?(?:responsible for|helped(?:\s+to)?(?:\s+with)?|assist(?:ed)?(?:\s+with)?|worked on|working on|involved in|participated in|tasked with|duties (?:included|include)|in charge of|handled|contributed to|took part in|exposure to|familiar with|did|tried)\s+/i;

const DEGREE_RE = /\b(ph\.?\s?d\.?|doctorate|master'?s|m\.s\.|m\.sc|mba|bachelor'?s|b\.s\.|b\.sc|b\.a\.|b\.eng|associate'?s|high school|ged)(?![a-z])/i;
const ROLE_RANGE_RE = /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2}\b|\b(?:19|20)\d{2}\b.{0,24}\b(?:present|current|now|today|ongoing|(?:19|20)\d{2})\b/i;

// ------------------------------------------------------------------ bullets

function rewriteBullets(blocks, before, evidenced, offers, accept) {
  const wanted = new Set(before.skills.filter((s) => !s.matched).map((s) => s.name));
  const evidence = EVIDENCE.filter((rule) => wanted.has(rule.name));
  const phrases = phrasePlans(before);
  const used = new Set();

  for (const block of blocks) {
    if (block.blank || block.heading) continue;
    if (['skills', 'header', 'education', 'certifications'].includes(block.section)) continue;
    const { marker, content } = splitMarker(block.raw);
    if (looksLikeRole(content)) continue;
    const statement = (block.section === 'experience' || block.section === 'projects') && !marker
      && (wordCount(content) >= 7 || (wordCount(content) >= 4 && /[.!]$/.test(content)));
    if (!marker && !statement) continue;

    const trialUsed = new Set(used);
    const trialEvidence = new Set(evidenced);
    const next = rewriteBullet(content, evidence, phrases, trialUsed, trialEvidence);
    if (!next || normalizeSpace(next) === normalizeSpace(content)) continue;
    const id = offerId('bullet', content);
    const applied = pushOffer(offers, {
      id,
      action: 'update',
      kind: 'Bullet',
      defaultOn: true,
      applied: gate(accept, id, true),
      title: 'Update a bullet',
      before: content,
      after: next,
      note: 'Wording only. The employer, dates, and numbers stay as written.',
    });
    if (!applied) continue;
    block.raw = `${marker || '- '}${next}`;
    for (const name of trialEvidence) evidenced.add(name);
    for (const key of trialUsed) used.add(key);
  }
}

function rewriteBullet(content, evidence, phrases, used, evidenced) {
  let hadPeriod = /[.!?]$/.test(content.trim());
  let text = content.trim().replace(/[.!?]+$/, '');
  text = dropFluff(text);
  text = plainDraft(text);
  text = dropFluff(text);
  text = polishUsedTo(text);
  text = ensureStrong(text);
  text = weave(text, evidence, phrases, used, evidenced);
  text = text.replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();
  text = text.replace(/^([a-z])/, (c) => c.toUpperCase());
  if (!text) return content.trim();
  if (hadPeriod && !/[.!?]$/.test(text)) text += '.';
  if (wordCount(text) > 42) return content.trim();
  return text;
}

function dropFluff(text) {
  return text
    .replace(/\s+[—–-]+\s+.+$/g, '')
    .replace(/,\s+(ensuring|fostering|showcasing|highlighting|demonstrating|underscoring|reflecting|allowing|enabling)\b.*$/i, '')
    .trim();
}

function polishUsedTo(text) {
  const past = { strengthen: 'Strengthened', improve: 'Improved', increase: 'Increased', reduce: 'Reduced', simplify: 'Simplified' };
  return text.replace(/^Used (.+?) to (strengthen|improve|increase|reduce|simplify) (.+)/i, (_, what, verb, target) => `${past[verb.toLowerCase()]} ${target} with ${what}`);
}

function ensureStrong(text) {
  if (analyzeBullet(text).strong) return text;
  if (/^(exposure to|familiar with)\b/i.test(text)) return text;
  if (analyzeBullet(text).weak) {
    const next = strengthenWeak(text);
    if (next !== text && analyzeBullet(next).strong) return next;
  }
  const swapped = text.replace(/^(used|using|applied|worked|helped|made|did)\b/i, (w) => ({
    used: 'Delivered', using: 'Delivered', applied: 'Delivered', worked: 'Built', helped: 'Partnered on', made: 'Built', did: 'Delivered',
  })[w.toLowerCase()] || w);
  if (analyzeBullet(swapped).strong) return swapped;
  return text;
}

function strengthenWeak(text) {
  const m = text.match(WEAK_PREFIX);
  if (!m || /exposure to|familiar with/i.test(m[0])) return text;
  let rest = text.slice(m[0].length);
  if (/^[a-z]+ing\b/i.test(rest)) {
    rest = rest.replace(/\b([A-Za-z]+ing)\b/g, (word, _group, offset, str) => {
      const pre = str.slice(0, offset);
      if (!(offset === 0 || /\b(and|to)\s+$/i.test(pre))) return word;
      const past = gerundToPast(word);
      if (!past) return word;
      return offset === 0 ? past : past.toLowerCase();
    });
  } else {
    rest = `${verbFor(m[0])} ${rest}`;
  }
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

function gerundToPast(word) {
  const mapped = GERUND_PAST[word.toLowerCase()];
  if (mapped) return mapped;
  if (word.length > 5 && /ing$/i.test(word)) {
    const base = word.slice(0, -3);
    return base.charAt(0).toUpperCase() + base.slice(1).toLowerCase() + 'ed';
  }
  return null;
}

function verbFor(prefix) {
  const p = prefix.toLowerCase();
  if (/worked on|working on/.test(p)) return 'Built';
  if (/in charge|handled/.test(p)) return 'Managed';
  if (/responsible/.test(p)) return 'Led';
  if (/helped|assisted/.test(p)) return 'Partnered on';
  if (/involved|participated|took part/.test(p)) return 'Collaborated on';
  if (/contributed/.test(p)) return 'Improved';
  return 'Delivered';
}

function weave(text, evidence, phrases, used, evidenced) {
  if (wordCount(text) > 34) return text;
  for (const rule of evidence) {
    if (used.has(rule.name) || !rule.test.test(text)) continue;
    evidenced.add(rule.name);
    const next = rule.apply(text);
    used.add(rule.name);
    if (next && next !== text && wordCount(next) <= 40) return next;
  }
  for (const plan of phrases) {
    if (used.has(plan.key) || !plan.fits(text)) continue;
    const next = plan.apply(text);
    if (!next || wordCount(next) > 40) continue;
    used.add(plan.key);
    return next;
  }
  return text;
}

function phrasePlans(ats) {
  return ats.phrases
    .filter((p) => p.status !== 'matched')
    .map((phrase) => {
      const anchor = anchorSkill(phrase, ats);
      if (!anchor) return null;
      const key = phrase.phrase.toLowerCase();
      return {
        key,
        fits: (bullet) => new RegExp(`\\b${escapeRegExp(anchor)}\\b`, 'i').test(bullet) && !bullet.toLowerCase().includes(key),
        apply: (bullet) => bullet.replace(new RegExp(`\\b${escapeRegExp(anchor)}\\b`, 'i'), (m) => `${m} (${phrase.phrase})`),
      };
    })
    .filter(Boolean);
}

function anchorSkill(phrase, ats) {
  let best = null;
  let bestDist = Infinity;
  const phraseNorm = normalize(phrase.phrase);
  for (const line of ats.jd.lines) {
    if (line.heading) continue;
    const norm = normalize(line.text);
    let at = norm.indexOf(phraseNorm);
    if (at < 0 && !phrase.stems.every((st) => stems(line.text).includes(st))) continue;
    if (at < 0) at = Math.floor(norm.length / 2);
    for (const skill of ats.skills) {
      if (!skill.matched || skill.soft) continue;
      let pos = norm.indexOf(normalize(skill.name));
      if (pos < 0) pos = skill.matchedText.map((t) => norm.indexOf(t)).find((i) => i >= 0) ?? -1;
      if (pos < 0) continue;
      const dist = Math.abs(pos - at);
      if (dist < bestDist) {
        bestDist = dist;
        best = skill.name;
      }
    }
  }
  return best;
}

function appendClause(text, clause) {
  return `${text.replace(/[.\s]+$/, '')}, ${clause}`;
}

// ------------------------------------------------------------------ summary, headline, skills

function chosenTitle(ats, headline) {
  const jdTitle = ats.title?.title;
  if (!jdTitle || !ats.title || ats.title.score < 60) return headline;
  const required = ats.experience.required?.years;
  const have = ats.experience.have.years;
  if (required && (!have || have < required)) return headline;
  return jdTitle;
}

function retitle(blocks, title, offers, accept) {
  const current = headlineOf(blocks);
  if (!title) return current;
  if (!current || current.toLowerCase() === title.toLowerCase()) return current || title;
  const applied = pushOffer(offers, {
    id: 'headline',
    action: 'update',
    kind: 'Headline',
    defaultOn: true,
    applied: gate(accept, 'headline', true),
    title: 'Update the headline to the job title',
    before: current,
    after: title,
    note: 'The posting and your dates support this title. Turn it off if it overstates your level.',
  });
  if (!applied) return current;
  blocks[headlineIndex(blocks)].raw = title;
  return title;
}

function buildSummary(blocks, before, title, evidenced) {
  const role = title || 'Professional';
  const years = resumeYears(fromBlocks(blocks)).years;
  const outside = findSkills(proseText(blocks), normalize(proseText(blocks)));
  const outsideNames = new Set(outside.keys());
  const lead = before.skills
    .filter((s) => s.matched && !s.soft && outsideNames.has(s.name) && !titleHas(role, s.name))
    .slice(0, 3)
    .map((s) => s.name);
  const yearBit = years >= 1 ? ` with ${formatYears(years)} of experience` : '';
  const skillBit = lead.length ? ` in ${humanList(lead)}` : '';
  const lines = [`${role}${yearBit}${skillBit}.`];

  const bullets = bulletContents(blocks);
  const metrics = bullets.filter((b) => analyzeBullet(b).metric);
  const highlights = metrics.length ? metrics : bullets.filter((b) => wordCount(b) >= 8);
  for (const bullet of highlights.slice(0, 1)) {
    const sentence = /[.!?]$/.test(bullet) ? bullet : `${bullet}.`;
    if (!lines.some((l) => normalize(l) === normalize(sentence))) lines.push(sentence);
  }

  for (const fact of uniqueSummaryFacts(blocks, before)) lines.push(fact);

  const also = before.skills
    .filter((s) => !s.soft && s.matched && !outsideNames.has(s.name) && !titleHas(role, s.name) && !lead.includes(s.name))
    .map((s) => s.name);
  for (const name of evidenced) {
    if (!outsideNames.has(name) && !lead.includes(name) && !also.includes(name)) also.push(name);
  }
  if (also.length) lines.push(`Also work with ${humanList(also.slice(0, 8))}.`);
  return lines;
}

function uniqueSummaryFacts(blocks, before) {
  const old = before.resume.sections.summary || [];
  const body = proseText(blocks);
  const kept = [];
  for (const sentence of splitSentences(old.map((l) => l.raw).join(' '))) {
    const nums = sentence.match(/\d+(?:\.\d+)?%?/g) || [];
    if (!nums.some((n) => !body.includes(n))) continue;
    let next = dropFluff(plainDraft(sentence.replace(/[.!?]+$/, '')));
    if (wordCount(next) < 4) continue;
    if (!/[.!?]$/.test(next)) next += '.';
    kept.push(next);
  }
  return kept.slice(0, 2);
}

function skillList(source, blocks, before, evidenced, confirmed, title) {
  const have = new Set([
    ...before.skills.filter((s) => s.matched && !s.soft).map((s) => s.name),
    ...evidenced,
    ...confirmed,
  ]);
  const canonical = [];
  const covered = new Set();
  const add = (name) => {
    const key = name.toLowerCase();
    if (!name || covered.has(key)) return;
    covered.add(key);
    canonical.push(name);
  };
  for (const skill of before.skills) {
    if (!have.has(skill.name)) continue;
    if (skill.soft && !confirmed.has(skill.name)) continue;
    if (/^(frontend|backend)$/i.test(skill.name) && titleHas(title, skill.name)) continue;
    add(skill.name);
  }
  for (const name of confirmed) add(name);

  const rest = [];
  const remember = (name) => {
    const key = name.toLowerCase();
    if (covered.has(key)) return;
    covered.add(key);
    rest.push(name);
  };
  for (const token of skillTokens(sectionBody(tagLines(source), 'skills').join('\n'))) {
    const hits = [...findSkills(token, normalize(token)).keys()];
    if (!hits.length) remember(token);
    else hits.forEach(remember);
  }
  return [...canonical, ...rest];
}

function skillLayout(text) {
  const lines = String(text || '').split('\n').map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return 'inline';
  const bullets = lines.filter((line) => BULLET_RE.test(line)).length;
  if (bullets >= 2 && bullets >= lines.length * 0.5) return 'bullet';
  const single = lines.filter((line) => wordCount(line.replace(BULLET_RE, '')) <= 4 && !/[,;|]/.test(line)).length;
  if (single >= 3 && single >= lines.length * 0.6) return 'lines';
  return 'inline';
}

function wrapSkills(items, layout = 'inline') {
  if (!items.length) return [];
  if (layout === 'bullet') return items.map((item) => `• ${item}`);
  if (layout === 'lines') return items;
  const lines = [];
  for (let i = 0; i < items.length; i += 10) lines.push(items.slice(i, i + 10).join(', '));
  return lines;
}

function gapList(before, after, confirmed) {
  const afterMatch = new Map(after.skills.map((s) => [s.name, s.matched]));
  return before.skills
    .filter((s) => !s.matched)
    .map((s) => ({ name: s.name, group: s.soft ? 'soft' : s.group, soft: s.soft, added: Boolean(afterMatch.get(s.name)), confirmed: confirmed.has(s.name) }));
}

// ------------------------------------------------------------------ document editing

function tagLines(text) {
  const rows = String(text || '').split('\n');
  let section = 'header';
  return rows.map((raw, i) => {
    if (!raw.trim()) return { raw, section, blank: true };
    let next = '';
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[j].trim()) { next = rows[j].trim(); break; }
    }
    const key = sectionKey(raw.trim(), section, next);
    if (key) {
      section = key;
      return { raw: raw.trim(), section, heading: true };
    }
    return { raw, section };
  });
}

function serialize(blocks) {
  return blocks
    .map((b) => b.raw.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function upsertSection(blocks, section, heading, bodyLines) {
  const body = bodyLines.filter((line) => line && line.trim());
  if (!body.length && section !== 'skills') return blocks;
  if (!body.length) return blocks;
  const headIdx = blocks.findIndex((b) => b.heading && b.section === section);
  const replacement = [
    ...body.map((raw) => ({ raw, section })),
    { raw: '', section, blank: true },
  ];
  if (headIdx >= 0) {
    let end = headIdx + 1;
    while (end < blocks.length && !blocks[end].heading) end++;
    const head = blocks[headIdx];
    return [...blocks.slice(0, headIdx), head, ...replacement, ...blocks.slice(end)];
  }
  const created = [{ raw: heading, section, heading: true }, ...replacement];
  if (section === 'summary') {
    const first = blocks.findIndex((b) => b.heading);
    const at = first < 0 ? blocks.length : first;
    return [...blocks.slice(0, at), ...created, ...blocks.slice(at)];
  }
  const trimmed = [...blocks];
  while (trimmed.length && trimmed[trimmed.length - 1].blank) trimmed.pop();
  return [...trimmed, { raw: '', section: 'header', blank: true }, ...created];
}

function ensureHeading(blocks, section, heading, predicate, offers, accept) {
  if (blocks.some((b) => b.heading && b.section === section)) return;
  const idx = blocks.findIndex((b) => !b.heading && !b.blank && b.section !== 'education' && b.section !== section && predicate(b.raw));
  if (idx < 0) return;
  const id = `section:${section}`;
  const applied = pushOffer(offers, {
    id,
    action: 'add',
    kind: 'Section',
    defaultOn: true,
    applied: gate(accept, id, true),
    title: `Add an “${heading}” heading`,
    after: heading,
    note: 'Applicant tracking systems look for this standard heading.',
  });
  if (!applied) return;
  blocks.splice(idx, 0, { raw: heading, section, heading: true });
  for (let i = idx + 1; i < blocks.length; i++) {
    if (blocks[i].heading) break;
    blocks[i].section = section;
  }
}

function sectionBody(blocks, section) {
  return blocks.filter((b) => b.section === section && !b.heading && !b.blank).map((b) => b.raw);
}

function headlineIndex(blocks) {
  const header = [];
  blocks.forEach((b, i) => { if (b.section === 'header' && !b.blank && !b.heading) header.push(i); });
  return header.find((i, n) => n > 0 && !isContact(blocks[i].raw) && wordCount(blocks[i].raw) <= 8 && !BULLET_RE.test(blocks[i].raw)) ?? -1;
}

function headlineOf(blocks) {
  const idx = headlineIndex(blocks);
  return idx >= 0 ? blocks[idx].raw.trim() : '';
}

function roleFromLine(blocks) {
  const role = blocks.find((b) => !b.heading && !b.blank && looksLikeRole(b.raw));
  if (!role) return '';
  const cut = splitMarker(role.raw).content.split(/\s+(?:at|@)\s+|\s*[,|]\s*|\s+[—–-]\s+/)[0].trim();
  if (!cut || wordCount(cut) > 6 || /\d/.test(cut)) return '';
  return cut;
}

function isContact(line) {
  return /@|\b(?:linkedin|github|https?:|www\.)|\(\d{3}\)|\b\d{3}[-.\s]\d{3}/i.test(line);
}

function looksLikeRole(raw) {
  const content = splitMarker(raw).content;
  return ROLE_RANGE_RE.test(content) && wordCount(content) <= 18 && !/[.!?]$/.test(content.trim());
}

function looksLikeDegree(raw) {
  const content = splitMarker(raw).content;
  return DEGREE_RE.test(content) && wordCount(content) <= 18;
}

function bulletContents(blocks) {
  return blocks
    .filter((b) => (b.section === 'experience' || b.section === 'projects') && !b.heading && !b.blank && BULLET_RE.test(b.raw) && !looksLikeRole(b.raw))
    .map((b) => splitMarker(b.raw).content);
}

function proseText(blocks) {
  return blocks
    .filter((b) => !b.heading && b.section !== 'skills' && b.section !== 'summary')
    .map((b) => b.raw)
    .join('\n');
}

function fromBlocks(blocks) {
  return { hasSection: (k) => blocks.some((b) => b.heading && b.section === k), sectionText: (keys) => blocks.filter((b) => keys.includes(b.section) && !b.heading).map((b) => b.raw).join('\n'), lines: blocks.map((b) => ({ raw: b.raw })) };
}

function splitMarker(raw) {
  const m = String(raw).match(BULLET_RE);
  if (!m) return { marker: null, content: String(raw).trim() };
  return { marker: m[0], content: raw.slice(m[0].length).trim() };
}

function skillTokens(text) {
  return String(text || '')
    .split(/[,;|\t\n]|[•·▪●►]/)
    .map((s) => s.replace(/^(?:[\s\-–—*]+|\d{1,2}[.)]\s*)+/, '').replace(/[.\s]+$/, '').trim())
    .filter((s) => s && !/:\s*$/.test(s))
    .flatMap((s) => {
      if (wordCount(s) <= 5) return [s];
      const hits = [...findSkills(s, normalize(s)).keys()];
      return hits.length ? hits : [];
    });
}

function titleHas(title, skill) {
  if (!title || !skill) return false;
  return new RegExp(`(?<![a-z0-9])${escapeRegExp(normalize(skill))}(?![a-z0-9])`, 'i').test(normalize(title));
}

function formatYears(years) {
  const whole = Math.floor(years);
  return `${whole}${years - whole >= 0.1 ? '+' : ''} years`;
}

function humanList(items) {
  if (items.length <= 1) return items[0] || '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function normalizeSpace(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}
