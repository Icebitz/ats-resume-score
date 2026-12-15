import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectAi } from '../js/ai-detect.js';
import { optimizeResume } from '../js/optimize.js';
import { SAMPLE_JD, SAMPLE_RESUME } from '../js/sample.js';

const NOW = new Date('2026-12-01T00:00:00Z');
const numbers = (text) => text.match(/\d+(?:\.\d+)?/g) || [];

test('tailoring raises the sample score without new facts or unconfirmed skills', () => {
  const result = optimizeResume(SAMPLE_RESUME, SAMPLE_JD, { now: NOW });
  assert.equal(result.reverted, false);
  assert.ok(result.after.total >= result.before.total + 5, `${result.before.total} -> ${result.after.total}`);
  assert.equal(/graphql/i.test(result.text), false);
  assert.equal(/responsible for/i.test(result.text), false);
  assert.match(result.text, /Brightpath Health/);
  assert.match(result.text, /Lumen Retail/);
  assert.match(result.text, /4\.1s to 1\.6s/);
  assert.match(result.text, /\$12M/);
  assert.match(result.text, /Resolved bugs and helped with releases/);
  assert.match(result.text, /web performance/i);
  assert.match(result.text, /state management/i);

  const allowed = new Set(numbers(SAMPLE_RESUME));
  const years = Math.floor(result.before.experience.have.years);
  if (years) allowed.add(String(years));
  for (const n of numbers(result.text)) assert.ok(allowed.has(n), `new number ${n}`);

  const again = optimizeResume(result.text, SAMPLE_JD, { now: NOW });
  assert.ok(again.after.total >= result.after.total);
  assert.equal(again.text.includes('design system and design system'), false);
  assert.equal((again.text.match(/\(state management\)/gi) || []).length, (result.text.match(/\(state management\)/gi) || []).length);

  const beforeAi = detectAi(SAMPLE_RESUME).aiScore;
  const afterAi = detectAi(result.text).aiScore;
  assert.ok(afterAi < beforeAi, `ai ${beforeAi} -> ${afterAi}`);
});

test('checked skills are added only to the skills list and raise the score further', () => {
  const plain = optimizeResume(SAMPLE_RESUME, SAMPLE_JD, { now: NOW });
  const withSkills = optimizeResume(SAMPLE_RESUME, SAMPLE_JD, { now: NOW, includeSkills: ['GraphQL', 'Next.js'] });
  assert.ok(withSkills.after.total > plain.after.total);
  const [body, skills = ''] = withSkills.text.split(/\nSkills\n/);
  assert.match(skills, /GraphQL/);
  assert.match(skills, /Next\.js/);
  assert.equal(/graphql/i.test(body), false);
  assert.equal(/next\.js/i.test(body), false);
});

test('a resume without headings gains standard sections and keeps its own title', () => {
  const jd = 'Backend Engineer\n\nRequirements\n- 3+ years of experience with Python\n- Bachelor\'s degree\n';
  const resume = `Sam Patel
sam@example.com

Software engineer at Acme from Jan 2019 to Present
Responsible for building internal tools.
Worked on the Python API.

B.S. in Computer Science, 2018
`;
  const result = optimizeResume(resume, jd, { now: NOW });
  assert.ok(result.after.total > result.before.total, `${result.before.total} -> ${result.after.total}`);
  assert.match(result.text, /^Experience$/m);
  assert.match(result.text, /^Education$/m);
  assert.match(result.text, /^Skills\nPython/m);
  assert.match(result.text, /Software engineer with \d\+? years of experience in Python/);
  assert.equal(/Backend Engineer/.test(result.text), false);
  assert.match(result.text, /Built the Python API/);
});

test('a summary fact that appears nowhere else is kept', () => {
  const resume = SAMPLE_RESUME.replace(
    /Summary\n[\s\S]*?\n\nExperience/,
    'Summary\nCut support tickets from 80 to 30 a week while on call.\n\nExperience',
  );
  const result = optimizeResume(resume, SAMPLE_JD, { now: NOW });
  assert.match(result.text, /80/);
  assert.match(result.text, /30/);
});

test('raise options can drop one update and can remove a stock line', () => {
  const full = optimizeResume(SAMPLE_RESUME, SAMPLE_JD, { now: NOW });
  const bullet = full.offers.find((o) => o.kind === 'Bullet' && o.action === 'update');
  const removal = full.offers.find((o) => o.action === 'remove');
  assert.ok(bullet);
  assert.ok(removal);
  assert.equal(removal.defaultOn, false);
  assert.equal(removal.applied, false);

  const withoutBullet = full.offers.filter((o) => o.defaultOn !== false && o.id !== bullet.id).map((o) => o.id);
  const partial = optimizeResume(SAMPLE_RESUME, SAMPLE_JD, { now: NOW, accept: withoutBullet });
  assert.ok(partial.text.includes(bullet.before));
  assert.equal(partial.offers.find((o) => o.id === bullet.id).applied, false);

  const withRemoval = full.offers.filter((o) => o.id !== 'summary' && (o.defaultOn !== false || o.id === removal.id)).map((o) => o.id);
  const cut = optimizeResume(SAMPLE_RESUME, SAMPLE_JD, { now: NOW, accept: withRemoval });
  assert.equal(cut.text.includes('Results-driven'), false);
  assert.equal(cut.offers.find((o) => o.id === removal.id).applied, true);
});

test('a vertical skills list keeps every skill', () => {
  const resume = `Sam Patel
sam@example.com

Experience
Engineer, Jan 2019 - Present
- Built an API used by 12 analysts.

Technical Skills
• Python
• React
• PostgreSQL
• FastAPI
`;
  const jd = 'Backend Engineer\nRequirements\n- Python\n- React\n- PostgreSQL\n';
  const result = optimizeResume(resume, jd, { now: NOW });
  const skills = result.text.split(/Technical Skills\n/)[1] || '';
  for (const name of ['Python', 'React', 'PostgreSQL', 'FastAPI']) assert.match(skills, new RegExp(name));
  assert.ok(skills.split('\n').filter(Boolean).length >= 4, skills);
});

test('skills written without commas are still collected', () => {
  const resume = `Sam Patel
sam@example.com

Experience
Engineer, Jan 2019 - Present
- Built an API used by 12 analysts.

Technical Skills
Python JavaScript TypeScript React PostgreSQL MongoDB Docker Kubernetes Git FastAPI
`;
  const jd = 'Backend Engineer\nRequirements\n- Python\n- React\n- PostgreSQL\n';
  const result = optimizeResume(resume, jd, { now: NOW });
  assert.match(result.text, /Python/);
  assert.match(result.text, /React/);
  assert.match(result.text, /PostgreSQL/);
  assert.match(result.text, /FastAPI/);
  assert.match(result.text, /JavaScript/);
});

test('a hyphenated role is not cut off', () => {
  const resume = `Ada Lovelace
ada@example.com

Co-founder at Analytical Engines — Jan 2020 – Present
- Built a Python model used by 12 analysts.

Education
B.S. in Mathematics, 2016
`;
  const jd = 'Data Scientist\n\nRequirements\n- 2+ years of experience with Python\n';
  const result = optimizeResume(resume, jd, { now: NOW });
  assert.match(result.text, /Co-founder with \d\+? years of experience in Python/);
  assert.match(result.text, /Analytical Engines/);
});
