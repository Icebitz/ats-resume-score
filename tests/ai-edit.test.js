import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keepsFacts, localRevise } from '../js/ai-edit.js';

const resume = `Jordan Lee
Engineer

Experience
- Cut page load from 4.1s to 1.6s by splitting routes.
- Passionate about leveraging modern technologies to drive meaningful impact across teams daily.`;

test('a local prompt can remove a quoted line and cannot add a number', () => {
  const removed = localRevise(resume, 'Remove "Passionate about leveraging modern technologies to drive meaningful impact across teams daily."');
  assert.equal(removed.text.includes('Passionate about'), false);
  assert.match(removed.text, /4\.1s to 1\.6s/);

  const blocked = localRevise(resume, 'Replace "4.1s" with "2.0s and 99% faster"');
  assert.match(blocked.text, /4\.1s/);
  assert.equal(blocked.text.includes('99'), false);
});

test('a model draft that invents a number or drops the name is rejected', () => {
  assert.equal(keepsFacts(resume, resume.replace('splitting routes', 'splitting the routes')), true);
  assert.equal(keepsFacts(resume, resume.replace('4.1s', '1s')), false);
  assert.equal(keepsFacts(resume, 'A different person\n- Cut page load from 4.1s to 1.6s.'), false);
});
