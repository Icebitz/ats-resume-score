import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from '../js/analyze.js';
import { analyzeBullet } from '../js/ats.js';
import { detectAi, plainDraft } from '../js/ai-detect.js';
import { findSkills } from '../js/skills.js';
import { layoutPdfText, parseResume, resumeYears, extractTitle, parseJobDescription, requiredYears, requiredEducation } from '../js/parse.js';
import { normalize, stem } from '../js/text.js';
import { SAMPLE_JD, SAMPLE_RESUME } from '../js/sample.js';

const NOW = new Date('2026-12-01T00:00:00Z');
const skillNames = (t) => [...findSkills(t, normalize(t)).keys()];

function phoneCheck(resume) {
  return analyze(resume, SAMPLE_JD, { now: NOW }).ats.format.checks.find((check) => check.label === 'Phone number');
}

test('a phone check ignores numbers inside a profile link', () => {
  const resume = `Vitalii Kampo
Agentic AI Engineer
Prague, Czechia • vitaliikampo@gmail.com • linkedin.com/n/vitalii-kampo-721705450

Summary
Agentic AI engineer with 7 years of experience in software architecture.

Experience
Agentic AI Engineer — Sep 2023 – Present
- Improved system performance by 20%.

Education
B.S. in Computer Science, 2018

Skills
Python, React`;
  assert.equal(phoneCheck(resume).value, 0);
  assert.equal(phoneCheck(SAMPLE_RESUME).value, 1);
  assert.equal(phoneCheck('Ada Lovelace\nada@email.com\n+420 777 123 456').value, 1);
  assert.equal(phoneCheck('Ada Lovelace\nada@email.com\n2018-2021').value, 0);
});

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

test('a skill in a bullet outranks the same skill on the skills list', () => {
  const jd = 'Engineer\nRequirements:\n- Experience with Python\n';
  const listed = 'Skills\nPython\nExperience\nEngineer, Jan 2020 - Present\n- Wrote internal tools for the billing team.\n';
  const shown = 'Skills\nPython\nExperience\nEngineer, Jan 2020 - Present\n- Wrote Python tools for the billing team.\n';
  const a = analyze(listed, jd, { now: NOW }).ats;
  const b = analyze(shown, jd, { now: NOW }).ats;
  assert.equal(a.skills.find((s) => s.name === 'Python').evidence, 'list');
  assert.equal(b.skills.find((s) => s.name === 'Python').evidence, 'experience');
  const hard = (ats) => ats.components.find((c) => c.key === 'hardSkills').score;
  assert.ok(hard(b) > hard(a), `${hard(a)} vs ${hard(b)}`);
});

test('the target title scores fully only from the headline or summary', () => {
  const jd = 'Data Analyst\nRequirements:\n- SQL\n';
  const buried = 'Alex Kim\nExperience\nData Analyst, Jan 2020 – Present\n- Wrote SQL reports for 40 stores.\n';
  const head = 'Alex Kim\nData Analyst\nSummary\nData analyst who writes SQL reports for retail teams each week.\nExperience\nData Analyst, Jan 2020 – Present\n- Wrote SQL reports for 40 stores.\n';
  const a = analyze(buried, jd, { now: NOW }).ats;
  const b = analyze(head, jd, { now: NOW }).ats;
  assert.equal(a.title.inHeadline, false);
  assert.equal(b.title.inHeadline, true);
  assert.ok(b.title.score > a.title.score);
});

test('a first-person bullet is flagged', () => {
  const bullet = analyzeBullet('I improved the pipeline for my team by 20%.');
  assert.ok(bullet.issues.includes('first-person'));
});

test('a skills section written as a list matches each item', () => {
  const jd = 'Engineer\nRequirements:\n- Python\n- React\n- PostgreSQL\n- C\n- R\n';
  const resume = `Skills
Languages
• Python
• C
• R
Frameworks
• React
Databases
• PostgreSQL
Experience
Engineer, Jan 2020 - Present
- Wrote internal tools for the billing team.
`;
  const body = parseResume(resume).sectionText(['skills']);
  assert.match(body, /Python/);
  assert.match(body, /React/);
  assert.match(body, /PostgreSQL/);
  const ats = analyze(resume, jd, { now: NOW }).ats;
  for (const name of ['Python', 'React', 'PostgreSQL', 'C', 'R']) {
    const skill = ats.skills.find((s) => s.name === name);
    assert.equal(skill?.evidence, 'list', name);
  }
});

test('a spoken-languages section after skills stays separate', () => {
  const resume = `Skills
Python, React

Languages
English — Native
Czech — Fluent
`;
  const parsed = parseResume(resume);
  assert.match(parsed.sectionText(['skills']), /Python/);
  assert.equal(/English/.test(parsed.sectionText(['skills'])), false);
  assert.match(parsed.sectionText(['other']), /English/);
});

test('pdf skill rows and cells stay separate words', () => {
  const rows = layoutPdfText([
    { str: 'Python', transform: [11, 0, 0, 11, 72, 700], width: 40, height: 11 },
    { str: 'React', transform: [11, 0, 0, 11, 72, 684], width: 32, height: 11 },
    { str: 'PostgreSQL', transform: [11, 0, 0, 11, 72, 668], width: 62, height: 11 },
  ]);
  assert.equal(rows, 'Python\nReact\nPostgreSQL');
  const cells = layoutPdfText([
    { str: 'Python', transform: [11, 0, 0, 11, 72, 700], width: 36, height: 11 },
    { str: 'React', transform: [11, 0, 0, 11, 140, 700], width: 30, height: 11 },
  ]);
  assert.equal(cells, 'Python React');
  assert.ok(skillNames(cells).includes('Python'));
  assert.ok(skillNames(cells).includes('React'));
  assert.equal(layoutPdfText([
    { str: 'Pyt', transform: [11, 0, 0, 11, 72, 700], width: 16, height: 11 },
    { str: 'hon', transform: [11, 0, 0, 11, 88, 700], width: 16, height: 11 },
  ]), 'Python');
  assert.equal(layoutPdfText([
    { str: 'Python', transform: [11, 0, 0, 11, 72, 700], width: 40, height: 11 },
    { str: 'React', transform: [11, 0, 0, 11, 72, 696], width: 32, height: 11 },
  ]), 'Python\nReact');
  assert.equal(layoutPdfText([
    { str: 'Python, ', hasEOL: false },
    { str: 'React', hasEOL: true },
  ]), 'Python, React');
});

test('plainDraft swaps stock words and keeps grammar', () => {
  assert.equal(plainDraft('Spearheaded a dynamic team.'), 'Led a team.');
  assert.equal(plainDraft('Leveraged an innovative pipeline.'), 'Used a pipeline.');
  assert.equal(plainDraft('Utilizing robust tooling, seamlessly'), 'Using reliable tooling, smoothly');
});
