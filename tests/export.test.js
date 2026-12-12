import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resumeFilename, resumeToDocx, resumeToPdf } from '../js/export.js';
import { optimizeResume } from '../js/optimize.js';
import { SAMPLE_JD, SAMPLE_RESUME } from '../js/sample.js';

const draft = `Jordan Lee
Frontend Engineer
jordan.lee@email.com

Summary
Shipped HTML & CSS for clinic scheduling.

Experience
Brightpath — Frontend Engineer
- Cut page load from 4.1s to 1.6s and kept the $12M renewal.

Skills
TypeScript, React
`;

test('docx is a word file of the raised resume', async () => {
  const bytes = new Uint8Array(await resumeToDocx(draft).arrayBuffer());
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  const files = unzipStore(bytes);
  assert.match(files['[Content_Types].xml'], /wordprocessingml\.document\.main\+xml/);
  const xml = files['word/document.xml'];
  assert.match(xml, /Jordan Lee/);
  assert.match(xml, /HTML &amp; CSS/);
  assert.match(xml, /4\.1s to 1\.6s/);
  assert.match(xml, /\$12M/);
  assert.match(xml, />Summary</);
  assert.equal(xml.includes('ATS'), false);
  assert.equal(resumeFilename(draft, 'docx'), 'Jordan-Lee-resume.docx');
});

test('pdf is a text file of the raised resume', async () => {
  const bytes = new Uint8Array(await resumeToPdf(draft).arrayBuffer());
  const raw = new TextDecoder('latin1').decode(bytes);
  assert.match(raw, /^%PDF-1\.4/);
  assert.match(raw, /%%EOF/);
  assert.match(raw, /Jordan Lee/);
  assert.match(raw, /4\.1s to 1\.6s/);
  assert.match(raw, /\$12M/);
  assert.equal(raw.includes('ATS match'), false);
  const xrefAt = Number(raw.match(/startxref\n(\d+)/)[1]);
  assert.equal(raw.slice(xrefAt, xrefAt + 4), 'xref');
  const entries = [...raw.matchAll(/\n(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
  assert.ok(entries.length >= 4);
  for (const [index, at] of entries.entries()) {
    assert.equal(raw.slice(at, at + `${index + 1} 0 obj`.length), `${index + 1} 0 obj`);
  }
});

test('a long raised resume stays inside the page and keeps its facts', async () => {
  const report = optimizeResume(SAMPLE_RESUME, SAMPLE_JD, { now: new Date('2026-12-01') });
  const docx = unzipStore(new Uint8Array(await resumeToDocx(report.text).arrayBuffer()))['word/document.xml'];
  const pdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(report.text).arrayBuffer()));
  assert.match(docx, /Brightpath/);
  assert.match(pdf, /Brightpath/);
  assert.match(docx, /\$12M/);
  assert.ok(pdf.includes('/Type /Page'));
  const long = `${'word '.repeat(80)}\n`.repeat(40);
  const longPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(`Ada Lovelace\n\n${long}`).arrayBuffer()));
  assert.ok((longPdf.match(/\/Type \/Page/g) || []).length >= 2);
});

function unzipStore(buf) {
  const files = {};
  let o = 0;
  while (o + 30 < buf.length && buf[o] === 0x50 && buf[o + 1] === 0x4b && buf[o + 2] === 0x03 && buf[o + 3] === 0x04) {
    const method = buf[o + 8] | (buf[o + 9] << 8);
    const size = buf[o + 18] | (buf[o + 19] << 8) | (buf[o + 20] << 16) | (buf[o + 21] << 24);
    const nameLen = buf[o + 26] | (buf[o + 27] << 8);
    const extra = buf[o + 28] | (buf[o + 29] << 8);
    const name = new TextDecoder().decode(buf.subarray(o + 30, o + 30 + nameLen));
    const start = o + 30 + nameLen + extra;
    assert.equal(method, 0, name);
    files[name] = new TextDecoder().decode(buf.subarray(start, start + size));
    o = start + size;
  }
  return files;
}
