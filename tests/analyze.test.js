import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analyze.js';
import { detectAi, plainDraft } from '../js/ai-detect.js';
import { findSkills } from '../js/skills.js';
import { parseResume, resumeYears, extractTitle, parseJobDescription, requiredYears, requiredEducation } from '../js/parse.js';
import { normalize, stem } from '../js/text.js';
import { SAMPLE_JD, SAMPLE_RESUME } from '../js/sample.js';

const NOW = new Date('2026-12-01T00:00:00Z');
const skillNames = (t) => [...findSkills(t, normalize(t)).keys()];

test('sample produces a complete, plausible report', () => {
  const { ats, ai, advice } = analyze(SAMPLE_RESUME, SAMPLE_JD, { now: NOW });
  assert.ok(ats.total > 40 && ats.total < 90, `total ${ats.total}`);
  assert.equal(ats.title.exact, true);
  assert.equal(ats.education.have.name, "Bachelor's");
  assert.equal(ats.experience.required.years, 5);
  assert.ok(ats.experience.have.years > 8 && ats.experience.have.years < 9);
  assert.ok(ats.skills.find((s) => s.name === 'GraphQL' && !s.matched));
  assert.ok(ats.skills.find((s) => s.name === 'Next.js' && s.group === 'preferred'));
  assert.ok(ai.aiScore >= 30, `ai ${ai.aiScore}`);
  assert.ok(advice.items.length > 3);
  assert.ok(advice.weakBullets.some((b) => b.text.startsWith('Responsible for')));
});

test('skill matching avoids common-word false positives', () => {
  assert.deepEqual(skillNames('I excel at the rest of the work in spring.'), []);
  assert.ok(skillNames('Advanced Microsoft Excel and REST APIs').includes('Excel'));
  assert.ok(skillNames('Built REST APIs').includes('REST APIs'));
  assert.ok(skillNames('Languages: Go, Python, C, C++').includes('Go'));
  assert.ok(skillNames('Languages: Go, Python, C, C++').includes('C'));
  assert.ok(!skillNames('Let us go to the store').includes('Go'));
  assert.ok(skillNames('machine-learning pipelines').includes('Machine learning'));
  assert.deepEqual(skillNames('JavaScript only').filter((n) => n === 'Java'), []);
});

test('stemming merges common inflections', () => {
  assert.equal(stem('managed'), stem('managing'));
  assert.equal(stem('manages'), stem('manage'));
  assert.equal(stem('pipelines'), stem('pipeline'));
  assert.equal(stem('running'), 'run');
});

test('experience years merge overlapping ranges', () => {
  const r = parseResume('Experience\nAcme, Jan 2018 - Dec 2019\nBeta, Jun 2019 – Jun 2020\n');
  const { fromDates } = resumeYears(r, NOW);
  assert.equal(fromDates, 2.5);
});

test('job description structure: title, required vs preferred, education', () => {
  const jd = 'Data Analyst\n\nRequirements:\n- 3+ years of experience with SQL\n- Bachelor\'s degree\n\nNice to have:\n- 6 years of experience with Tableau\n';
  const parsed = parseJobDescription(jd);
  assert.equal(extractTitle(jd), 'Data Analyst');
  assert.equal(requiredYears(parsed.lines).years, 3);
  assert.equal(requiredEducation(parsed.lines).name, "Bachelor's");
  const { ats } = analyze('Experience\n- Wrote SQL reports for 40 stores\n' + 'filler words here '.repeat(20), jd, { now: NOW });
  assert.equal(ats.skills.find((s) => s.name === 'SQL').group, 'required');
  assert.equal(ats.skills.find((s) => s.name === 'Tableau').group, 'preferred');
});

test('AI-style prose scores higher than plain, specific prose', () => {
  const human = `Experience
- Cut AWS spend 31% by moving batch jobs to spot instances.
- Wrote the on-call runbook; pages dropped from 40 to 12 a month.
- Fixed a race in the Kafka consumer that dropped about 1 in 5,000 events.
- Interviewed 30 candidates and hired 4 engineers for the payments team.
- Built a small Go service that resizes images for the iOS app.
- Ran the weekly incident review.`;
  const generated = `Experience
- Spearheaded transformative initiatives, ensuring seamless alignment across cross-functional teams.
- Leveraged cutting-edge solutions to drive meaningful impact, fostering a culture of innovation.
- Orchestrated robust strategies to elevate operational excellence, showcasing unwavering dedication.
- Championed holistic approaches to navigate complex challenges, resulting in enhanced synergy.
- Cultivated dynamic partnerships with key stakeholders, underscoring a commitment to excellence.
- Harnessed innovative frameworks to bolster efficiency, empowering teams to thrive.`;
  const h = detectAi(human);
  const g = detectAi(generated);
  assert.ok(h.aiScore < 30, `human ${h.aiScore}`);
  assert.ok(g.aiScore > 60, `generated ${g.aiScore}`);
  assert.equal(g.verdict.key, 'ai');
});

test('plainDraft swaps stock words and keeps grammar', () => {
  assert.equal(plainDraft('Spearheaded a dynamic team.'), 'Led a team.');
  assert.equal(plainDraft('Leveraged an innovative pipeline.'), 'Used a pipeline.');
  assert.equal(plainDraft('Utilizing robust tooling, seamlessly'), 'Using reliable tooling, smoothly');
});
