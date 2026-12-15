import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resumeFilename, resumePreviewHtml, resumeToDocx, resumeToPdf } from '../js/export.js';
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

test('list lines share one bullet and drop the hyphen', async () => {
  const source = `Jordan Lee

Experience
Frontend Engineer, Brightpath Health — Mar 2021 – Present
- Led the migration of the dashboard.
Built a shared library of 40 components.
* Wrote unit tests for the checkout.
1. Mentored two engineers on the team.

Skills
- TypeScript
React, Redux
`;
  const html = resumePreviewHtml(source);
  assert.match(html, /sheet-bullet"><span class="sheet-mark">•<\/span><span>Led the migration of the dashboard\./);
  assert.match(html, /sheet-bullet"><span class="sheet-mark">•<\/span><span>Built a shared library of 40 components\./);
  assert.match(html, /sheet-bullet"><span class="sheet-mark">•<\/span><span>Wrote unit tests for the checkout\./);
  assert.match(html, /sheet-bullet"><span class="sheet-mark">1\.<\/span><span>Mentored two engineers on the team\./);
  assert.match(html, /sheet-bullet"><span class="sheet-mark">•<\/span><span>TypeScript/);
  assert.match(html, /sheet-body">React, Redux/);
  assert.match(html, /sheet-role">Frontend Engineer/);
  assert.match(html, /sheet-org">Brightpath Health/);
  assert.match(html, /sheet-when">Mar 2021 – Present/);
  assert.equal(html.includes('- Led'), false);
  assert.equal(html.includes('* Wrote'), false);

  const xml = unzipStore(new Uint8Array(await resumeToDocx(source, 'editorial').arrayBuffer()))['word/document.xml'];
  assert.match(xml, /• Led the migration/);
  assert.equal(xml.includes('- Led'), false);
  const pdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(source, 'compact').arrayBuffer()));
  assert.match(pdf, /\\225 Led the migration/);
  assert.equal(pdf.includes('- Led'), false);
});

test('experience, education, and qualifications show role, organization, and date', async () => {
  const source = `Jordan Lee

Experience
Frontend Engineer, Brightpath Health, Portland, OR — Mar 2021 – Present
- Led the migration.
Software Developer at Lumen Retail — Jun 2018 – Feb 2021

Education
Oregon State University, B.S. in Computer Science, 2018

Qualifications
AWS Certified Developer, Amazon Web Services, 2021
`;
  const html = resumePreviewHtml(source);
  assert.match(html, /sheet-role">Frontend Engineer/);
  assert.match(html, /sheet-org">Brightpath Health · Portland, OR/);
  assert.match(html, /sheet-when">Mar 2021 – Present/);
  assert.match(html, /sheet-role">Software Developer/);
  assert.match(html, /sheet-org">Lumen Retail/);
  assert.match(html, /sheet-when">Jun 2018 – Feb 2021/);
  assert.match(html, /sheet-role">B\.S\. in Computer Science/);
  assert.match(html, /sheet-org">Oregon State University/);
  assert.match(html, /sheet-when">2018/);
  assert.match(html, /sheet-role">AWS Certified Developer/);
  assert.match(html, /sheet-org">Amazon Web Services/);
  assert.match(html, /sheet-when">2021/);
  assert.match(html, /Led the migration/);

  const xml = unzipStore(new Uint8Array(await resumeToDocx(source).arrayBuffer()))['word/document.xml'];
  assert.match(xml, /<w:b\/>/);
  assert.match(xml, /Frontend Engineer/);
  assert.match(xml, /Brightpath Health · Portland, OR/);
  assert.match(xml, /w:val="right"/);
  const pdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(source).arrayBuffer()));
  assert.match(pdf, /Frontend Engineer/);
  assert.match(pdf, /Oregon State University/);
  assert.match(pdf, /Amazon Web Services/);
});

test('qualifications keep the credential, issuer, and date together', () => {
  const html = resumePreviewHtml(`Jordan Lee

Professional Qualifications
- AWS Certified Developer, Amazon Web Services, 2021
Google Cloud Professional Cloud Architect (2021)

Academic Qualifications
Bachelor of Science in Computer Science
Oregon State University — 2018
Oregon State University
B.S. in Computer Science, 2016
B.Sc. (Hons) Computer Science, First Class, University of Manchester, 2014
`);
  assert.match(html, /sheet-heading">Professional Qualifications/);
  assert.match(html, /sheet-role">AWS Certified Developer/);
  assert.match(html, /sheet-org">Amazon Web Services/);
  assert.match(html, /sheet-when">2021/);
  assert.equal(html.includes('- AWS'), false);
  assert.match(html, /sheet-role">Google Cloud Professional Cloud Architect/);
  assert.match(html, /sheet-when">2021/);
  assert.match(html, /sheet-role">Bachelor of Science in Computer Science/);
  assert.match(html, /sheet-org">Oregon State University/);
  assert.match(html, /sheet-when">2018/);
  assert.match(html, /sheet-role">B\.S\. in Computer Science/);
  assert.match(html, /sheet-role">B\.Sc\. \(Hons\) Computer Science, First Class/);
  assert.match(html, /sheet-org">University of Manchester/);
  assert.match(html, /sheet-when">2014/);
});

test('a qualification description stays with its course', () => {
  const html = resumePreviewHtml(`Jordan Lee

Qualifications
Data Science and AI in Practice, Udemy, 2021
Applied machine learning, data pipelines and enterprise AI integration
Full Stack Web Development, freeCodeCamp, 2018
Scalable frontend and backend development practices
`);
  assert.equal(html.match(/class="sheet-entry"/g).length, 2);
  assert.match(html, /sheet-role">Data Science and AI in Practice/);
  assert.match(html, /sheet-org">Udemy/);
  assert.match(html, /sheet-when">2021/);
  assert.match(html, /sheet-note">Applied machine learning, data pipelines and enterprise AI integration/);
  assert.match(html, /sheet-role">Full Stack Web Development/);
  assert.match(html, /sheet-org">freeCodeCamp/);
  assert.match(html, /sheet-when">2018/);
  assert.match(html, /sheet-note">Scalable frontend and backend development practices/);
  assert.equal(html.includes('sheet-role">Applied machine learning'), false);
  assert.equal(html.includes('sheet-role">Scalable frontend'), false);
});

test('the preview uses the same document theme as the saved file', () => {
  const editorial = resumePreviewHtml(draft, 'editorial');
  const slate = resumePreviewHtml(draft, 'slate');
  assert.match(editorial, /sheet-editorial/);
  assert.match(editorial, /sheet-header/);
  assert.match(editorial, /SUMMARY/);
  assert.match(editorial, /HTML &amp; CSS/);
  assert.equal(editorial.includes('<script'), false);
  assert.match(slate, /sheet-slate/);
  assert.match(slate, />Summary</);
  assert.match(slate, /\$12M/);
});

test('a document theme changes the saved resume', async () => {
  const editorial = unzipStore(new Uint8Array(await resumeToDocx(draft, 'editorial').arrayBuffer()))['word/document.xml'];
  const slate = unzipStore(new Uint8Array(await resumeToDocx(draft, 'slate').arrayBuffer()))['word/document.xml'];
  const compact = unzipStore(new Uint8Array(await resumeToDocx(draft, 'missing').arrayBuffer()))['word/document.xml'];
  assert.match(editorial, /Georgia/);
  assert.match(editorial, /w:jc w:val="center"/);
  assert.match(editorial, />SUMMARY</);
  assert.match(slate, /0F6E68/);
  assert.match(slate, />Summary</);
  assert.match(compact, /Calibri/);

  const editorialPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'editorial').arrayBuffer()));
  const slatePdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'slate').arrayBuffer()));
  assert.match(editorialPdf, /Times-Roman/);
  assert.match(editorialPdf, /Times-Bold/);
  assert.match(editorialPdf, /SUMMARY/);
  assert.match(slatePdf, /0\.059 0\.431 0\.408/);
  assert.match(slatePdf, /Summary/);
  assert.match(editorialPdf, /4\.1s to 1\.6s/);
  assert.match(slatePdf, /\$12M/);
});

test('professional templates change the preview and the saved resume', async () => {
  const executive = resumePreviewHtml(draft, 'executive');
  const corporate = resumePreviewHtml(draft, 'corporate');
  const modern = resumePreviewHtml(draft, 'modern');
  const traditional = resumePreviewHtml(draft, 'traditional');
  const minimal = resumePreviewHtml(draft, 'minimal');
  const analyst = resumePreviewHtml(draft, 'analyst');
  assert.match(executive, /sheet-executive/);
  assert.match(executive, /has-heading-rule/);
  assert.match(executive, /SUMMARY/);
  assert.match(corporate, /sheet-corporate/);
  assert.match(corporate, /JORDAN LEE/);
  assert.match(modern, /sheet-modern/);
  assert.match(modern, /has-name-rule/);
  assert.match(modern, />Summary</);
  assert.match(traditional, /sheet-traditional/);
  assert.match(traditional, /is-centered/);
  assert.match(traditional, />Summary</);
  assert.equal(traditional.includes('SUMMARY'), false);
  assert.match(minimal, /sheet-minimal/);
  assert.match(minimal, /SUMMARY/);
  assert.match(analyst, /sheet-analyst/);
  assert.match(analyst, /is-tight/);

  const executiveDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'executive').arrayBuffer()))['word/document.xml'];
  const corporateDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'corporate').arrayBuffer()))['word/document.xml'];
  const analystDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'analyst').arrayBuffer()))['word/document.xml'];
  const minimalDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'minimal').arrayBuffer()))['word/document.xml'];
  assert.match(executiveDoc, /Georgia/);
  assert.match(executiveDoc, /1B3A4B/);
  assert.match(executiveDoc, />SUMMARY</);
  assert.match(executiveDoc, /w:pBdr/);
  assert.match(corporateDoc, /Arial/);
  assert.match(corporateDoc, />JORDAN LEE</);
  assert.match(corporateDoc, /0B2545/);
  assert.match(analystDoc, /Arial/);
  assert.match(analystDoc, /w:pBdr/);
  assert.match(minimalDoc, /5B6B7C/);
  assert.equal(minimalDoc.includes('w:pBdr'), false);

  const executivePdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'executive').arrayBuffer()));
  const corporatePdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'corporate').arrayBuffer()));
  assert.match(executivePdf, /Times-Bold/);
  assert.match(executivePdf, /0\.106 0\.227 0\.294/);
  assert.match(executivePdf, /SUMMARY/);
  assert.match(corporatePdf, /JORDAN LEE/);
  assert.match(corporatePdf, /4\.1s to 1\.6s/);
});

test('geometric templates keep a photo area and flat shapes', async () => {
  const classic = resumePreviewHtml(draft, 'classic');
  const portrait = resumePreviewHtml(draft, 'portrait');
  const medallion = resumePreviewHtml(draft, 'medallion');
  const rail = resumePreviewHtml(draft, 'rail');
  const band = resumePreviewHtml(draft, 'band');
  const blocks = resumePreviewHtml(draft, 'blocks');
  const facet = resumePreviewHtml(draft, 'facet');
  assert.equal(classic.includes('sheet-photo'), false);
  assert.match(portrait, /sheet-portrait/);
  assert.match(portrait, /sheet-photo"/);
  assert.match(portrait, /Photo area/);
  assert.match(portrait, />Photo</);
  const uploaded = resumePreviewHtml(draft, 'portrait', 'data:image/jpeg;base64,abc');
  assert.match(uploaded, /sheet-photo has-image/);
  assert.match(uploaded, /src="data:image\/jpeg;base64,abc"/);
  assert.equal(resumePreviewHtml(draft, 'classic', 'data:image/jpeg;base64,abc').includes('<img'), false);
  assert.match(portrait, /\$12M/);
  assert.match(medallion, /sheet-photo is-circle/);
  assert.match(medallion, /SUMMARY/);
  assert.match(rail, /sheet-rail-bar/);
  assert.match(rail, /sheet-photo/);
  assert.match(band, /sheet-band/);
  assert.equal(band.includes('sheet-photo'), false);
  assert.match(blocks, /sheet-marks/);
  assert.match(blocks, /sheet-blocks/);
  assert.match(facet, /sheet-facet/);
  assert.match(facet, /sheet-marks/);

  const portraitDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'portrait').arrayBuffer()))['word/document.xml'];
  const railDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'rail').arrayBuffer()))['word/document.xml'];
  const bandDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'band').arrayBuffer()))['word/document.xml'];
  const blocksDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'blocks').arrayBuffer()))['word/document.xml'];
  assert.match(portraitDoc, /w:tbl/);
  assert.match(portraitDoc, />Photo</);
  assert.match(portraitDoc, /\$12M/);
  assert.match(railDoc, /0B2545/);
  assert.match(railDoc, />Photo</);
  assert.match(railDoc, /Jordan Lee/);
  assert.match(bandDoc, /0F6E68/);
  assert.match(bandDoc, /FFFFFF/);
  assert.equal(bandDoc.includes('>Photo<'), false);
  assert.match(blocksDoc, /1F4E79/);
  assert.match(blocksDoc, /FFFFFF/);

  const portraitPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'portrait').arrayBuffer()));
  const medallionPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'medallion').arrayBuffer()));
  const bandPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'band').arrayBuffer()));
  const railPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'rail').arrayBuffer()));
  assert.match(portraitPdf, /\(Photo\)/);
  assert.match(portraitPdf, / re f/);
  assert.match(portraitPdf, /\$12M/);
  assert.match(medallionPdf, /\(Photo\)/);
  assert.match(medallionPdf, / c\n/);
  assert.match(medallionPdf, /SUMMARY/);
  assert.match(bandPdf, /0\.059 0\.431 0\.408/);
  assert.match(bandPdf, /1\.000 1\.000 1\.000/);
  assert.match(bandPdf, /Jordan Lee/);
  assert.match(railPdf, /\(Photo\)/);
  assert.match(railPdf, /0\.043 0\.145 0\.271/);
  assert.match(railPdf, /\$12M/);
});

test('more photo templates keep a picture area', async () => {
  const cameo = resumePreviewHtml(draft, 'cameo');
  const mast = resumePreviewHtml(draft, 'mast');
  const plaque = resumePreviewHtml(draft, 'plaque');
  const ledger = resumePreviewHtml(draft, 'ledger');
  assert.match(cameo, /sheet-cameo/);
  assert.match(cameo, /sheet-photo is-circle/);
  assert.match(mast, /sheet-mast/);
  assert.match(mast, /sheet-photo"/);
  assert.equal(mast.includes('is-circle'), false);
  assert.match(plaque, /sheet-plaque/);
  assert.match(plaque, /sheet-photo"/);
  assert.match(ledger, /sheet-ledger/);
  assert.match(ledger, /sheet-rail-bar/);
  assert.match(ledger, /sheet-photo is-circle/);
  for (const html of [cameo, mast, plaque, ledger]) assert.match(html, />Photo</);

  const cameoDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'cameo').arrayBuffer()))['word/document.xml'];
  const mastDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'mast').arrayBuffer()))['word/document.xml'];
  const plaqueDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'plaque').arrayBuffer()))['word/document.xml'];
  const ledgerDoc = unzipStore(new Uint8Array(await resumeToDocx(draft, 'ledger').arrayBuffer()))['word/document.xml'];
  assert.match(cameoDoc, />Photo</);
  assert.match(cameoDoc, /0F6E68/);
  assert.match(mastDoc, />Photo</);
  assert.match(mastDoc, /1B3A4B/);
  assert.match(mastDoc, /FFFFFF/);
  assert.match(plaqueDoc, />Photo</);
  assert.match(plaqueDoc, /8A5A32/);
  assert.match(plaqueDoc, /Georgia/);
  assert.match(ledgerDoc, />Photo</);
  assert.match(ledgerDoc, /1F4E3A/);

  const cameoPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'cameo').arrayBuffer()));
  const mastPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'mast').arrayBuffer()));
  const plaquePdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'plaque').arrayBuffer()));
  const ledgerPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(draft, 'ledger').arrayBuffer()));
  assert.match(cameoPdf, /\(Photo\)/);
  assert.match(cameoPdf, / c\n/);
  assert.match(mastPdf, /\(Photo\)/);
  assert.match(mastPdf, /0\.106 0\.227 0\.294/);
  assert.match(mastPdf, /1\.000 1\.000 1\.000/);
  assert.match(plaquePdf, /\(Photo\)/);
  assert.match(plaquePdf, / re f/);
  assert.match(plaquePdf, /0\.541 0\.353 0\.196/);
  assert.match(ledgerPdf, /\(Photo\)/);
  assert.match(ledgerPdf, / c\n/);
  assert.match(ledgerPdf, /0\.122 0\.306 0\.227/);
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

test('paper size sets the saved page', async () => {
  const letter = unzipStore(new Uint8Array(await resumeToDocx(SAMPLE_RESUME, 'classic', 'letter').arrayBuffer()))['word/document.xml'];
  const a4 = unzipStore(new Uint8Array(await resumeToDocx(SAMPLE_RESUME, 'classic', 'a4').arrayBuffer()))['word/document.xml'];
  const legal = unzipStore(new Uint8Array(await resumeToDocx(SAMPLE_RESUME, 'classic', 'legal').arrayBuffer()))['word/document.xml'];
  assert.match(letter, /w:w="12240" w:h="15840"/);
  assert.match(a4, /w:w="11906" w:h="16838"/);
  assert.match(legal, /w:w="12240" w:h="20160"/);
  const a4Pdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(SAMPLE_RESUME, 'classic', 'a4').arrayBuffer()));
  const legalPdf = new TextDecoder('latin1').decode(new Uint8Array(await resumeToPdf(SAMPLE_RESUME, 'classic', 'legal').arrayBuffer()));
  assert.match(a4Pdf, /MediaBox \[0 0 595\.28 841\.89\]/);
  assert.match(legalPdf, /MediaBox \[0 0 612 1008\]/);
  assert.match(a4, /w:pos="9746"/);
  assert.match(letter, /w:pos="10080"/);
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
