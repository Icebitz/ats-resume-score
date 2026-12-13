export const BULLET_ISSUES = {
  'no-metric': 'No number: add scale, % change, time saved, revenue, or users',
  'weak-opener': 'Weak opening: start with what you did ("Built", "Cut", "Led")',
  'no-action-verb': 'Does not open with an action verb',
  passive: 'Passive voice: make yourself the subject',
  'too-long': 'Too long: split it or trim to about 30 words',
  'too-short': 'Too thin: add the context and the result (about 8 words or more)',
  'first-person': 'First person: drop “I”, “my”, and “me”, and start with the action',
};

const ISSUE_WEIGHT = { 'no-metric': 2, 'weak-opener': 2, 'no-action-verb': 1, passive: 1, 'too-long': 1, 'too-short': 1, 'first-person': 2 };
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };

export function recommend(ats, ai) {
  const items = [];
  const add = (priority, area, title, detail, list) => items.push({ priority, area, title, detail, list });

  const hard = ats.skills.filter((s) => !s.soft);
  const missingReq = hard.filter((s) => !s.matched && s.group === 'required');
  const missingPref = hard.filter((s) => !s.matched && s.group === 'preferred');
  const listedOnly = hard.filter((s) => s.evidence === 'list');
  const summaryOnly = hard.filter((s) => s.evidence === 'context');
  const missingSoft = ats.skills.filter((s) => s.soft && !s.matched);

  if (missingReq.length) {
    add('high', 'Keywords', `Add ${missingReq.length} core skill${missingReq.length > 1 ? 's' : ''} the job asks for`,
      'These appear in the main or required part of the posting. If you have real experience with them, list them in Skills and mention them in the bullet where you used them. ATS systems match exact names, so use the posting\'s spelling.',
      missingReq.map((s) => s.name));
  }
  if (missingPref.length) {
    add('medium', 'Keywords', 'Cover the "nice to have" skills you actually have',
      'Preferred skills break ties between similar candidates. Only add the ones you could talk about in an interview.',
      missingPref.map((s) => s.name));
  }
  if (listedOnly.length) {
    add('medium', 'Evidence', 'Back up skills that only appear in your Skills list',
      'A skills-list mention counts about half. Name each one in an experience or project bullet that shows what you did with it.',
      listedOnly.map((s) => s.name));
  }
  if (summaryOnly.length) {
    add('medium', 'Evidence', 'Show summary skills inside a bullet',
      'These skills are named in the profile or summary and nowhere in experience. A bullet that shows the work counts more than a sentence at the top.',
      summaryOnly.map((s) => s.name));
  }

  const missingPhrases = ats.phrases.filter((p) => p.status === 'missing');
  const partialPhrases = ats.phrases.filter((p) => p.status === 'partial');
  if (missingPhrases.length) {
    const important = missingPhrases.some((p) => p.importance >= 4);
    add(important ? 'high' : 'medium', 'Keywords', 'Mirror the posting\'s recurring terms',
      'These terms recur in the job description but not in your resume. Work the relevant ones into your summary and bullets naturally; don\'t paste them in as a list.',
      missingPhrases.map((p) => p.phrase));
  }
  if (partialPhrases.length) {
    add('low', 'Keywords', 'Use the exact phrasing for near-matches',
      'Your resume has the individual words but not the phrase. Many ATS systems match whole phrases, so use the posting\'s wording where it fits.',
      partialPhrases.map((p) => p.phrase));
  }

  if (ats.title?.inResume && !ats.title.inHeadline) {
    add('medium', 'Title', `Move "${ats.title.title}" into the headline or summary`,
      'The title is on the resume, but searches often look at the top. Put the closest honest version in the headline or the first line of the summary.');
  } else if (ats.title && ats.title.score < 70) {
    add(ats.title.score < 45 ? 'high' : 'medium', 'Title', `Echo the target title "${ats.title.title}"`,
      `Recruiters often search by job title. If it honestly describes you, put "${ats.title.title}" (or the closest true version) in your headline or the first line of your summary.${ats.title.missingWords.length ? ` Missing words: ${ats.title.missingWords.join(', ')}.` : ''}`);
  }

  const { required: reqYears, have } = ats.experience;
  if (reqYears) {
    if (!have.years) {
      add('high', 'Experience', 'Make your years of experience countable',
        `The posting asks for ${reqYears.years}+ years, but no employment date ranges could be read. Give every role a range like "Mar 2021 – Present" on the same line as the title or company.`);
    } else if (have.years < reqYears.years) {
      add(have.years < reqYears.years * 0.75 ? 'high' : 'medium', 'Experience', `Address the experience gap (${have.years} vs ${reqYears.years}+ years)`,
        'Count all relevant work: internships, freelance, open-source, or research roles with date ranges. Lead with the scope and seniority of what you have done to offset fewer years.');
    }
  }

  const { required: eduReq, have: eduHave } = ats.education;
  if (eduReq && eduHave.level < eduReq.level) {
    add(eduReq.preferred || eduReq.equivalentOk ? 'low' : 'medium', 'Education', `${eduReq.name} ${eduReq.preferred ? 'preferred' : 'requested'}`,
      eduHave.level === 0
        ? 'No degree was detected. If you have one, put it under an "Education" heading with the degree name spelled out (e.g. "Bachelor of Science in ...").'
        : `Your highest detected degree is ${eduHave.name}. ${eduReq.equivalentOk ? 'The posting accepts equivalent experience, so emphasize depth of practice.' : 'Highlight relevant certifications or coursework to compensate.'}`);
  }

  const bullets = ats.bullets;
  if (bullets.length) {
    const noMetric = bullets.filter((b) => !b.metric).length;
    if (noMetric / bullets.length > 0.5) {
      add('high', 'Impact', `Quantify your results (${noMetric} of ${bullets.length} bullets have no numbers)`,
        'Numbers are the fastest proof of impact: team size, users, revenue, % improvement, time saved, volume handled. Approximate figures ("~40%") are fine if they are honest.');
    }
    const weak = bullets.filter((b) => b.weak).length;
    if (weak >= 2) {
      add('medium', 'Impact', `Rewrite ${weak} duty-style bullets`,
        'Bullets that start with "Responsible for", "Helped" or "Worked on" describe a job, not an accomplishment. Start with the action and end with the outcome.');
    }
  } else {
    add('high', 'Impact', 'Add achievement bullets under each role', 'No bullets were found. List 3–6 accomplishments per role, each starting with an action verb and ending with a result.');
  }

  const failing = ats.format.checks.filter((c) => c.value < 1);
  if (failing.length) {
    const critical = failing.some((c) => /Email|Experience/.test(c.label) && c.value === 0);
    add(critical ? 'high' : 'medium', 'Format', 'Fix ATS parsing issues', 'These affect how reliably an applicant tracking system reads your resume.',
      failing.map((c) => `${c.label}: ${c.tip}`));
  }

  if (ats.stuffed.length) {
    add('medium', 'Format', 'Reduce keyword repetition',
      'These terms appear 7+ times. Modern ATS systems and recruiters treat heavy repetition as keyword stuffing.', ats.stuffed);
  }
  if (missingSoft.length) {
    add('low', 'Keywords', 'Show the soft skills the posting values',
      'Don\'t list them as adjectives; show them through a bullet (e.g. mentoring, presenting to leadership, resolving a conflict).', missingSoft.map((s) => s.name));
  }

  if (ai.aiScore != null && ai.aiScore >= 30) {
    add(ai.aiScore >= 55 ? 'high' : 'medium', 'Humanize', 'Make the writing sound like you',
      'Recruiters increasingly discount resumes that read as AI-generated. See the Humanize tab for line-by-line fixes.',
      ai.signals.filter((s) => s.value >= 0.4).sort((a, b) => b.value * b.weight - a.value * a.weight).map((s) => s.tip));
  }

  items.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);

  const weakBullets = bullets
    .filter((b) => b.issues.length)
    .map((b) => ({ ...b, severity: b.issues.reduce((a, i) => a + ISSUE_WEIGHT[i], 0) }))
    .sort((a, b) => b.severity - a.severity)
    .slice(0, 8);

  return { items, weakBullets, suggestSkill: missingReq[0]?.name || missingPref[0]?.name || null };
}
