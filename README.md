# Resume Score

Score a resume against a job description, check how AI-generated the writing reads, and get a ranked list of fixes. Everything runs in the browser; nothing is uploaded.

## Run

```bash
npm start        # http://localhost:5173  (no install needed, Node 18+)
npm test
```

Any static file server works too, since the app is plain HTML, CSS, and ES modules. PDF and DOCX upload load `pdf.js` / `mammoth` from jsDelivr on first use; pasting text works offline.

## How scoring works

**ATS match (0–100)** is a weighted average of eight factors. Factors the posting doesn't mention (e.g. no degree requirement) are dropped and the weights re-normalized.

| Factor | Weight | What it measures |
| --- | --- | --- |
| Hard skills | 30 | Tools/skills from a ~300-entry dictionary found in the posting, weighted by section (required > responsibilities > preferred) and repetition |
| Keywords & phrases | 15 | Other recurring terms and two-word phrases from the posting |
| Soft skills | 5 | Communication, leadership, mentoring, etc. |
| Job title | 10 | Target title in your headline/summary/role lines |
| Experience | 10 | Years from merged employment date ranges vs. "X+ years" |
| Education | 5 | Highest degree vs. requested degree |
| Measurable impact | 10 | Share of bullets with numbers and action-verb openers |
| ATS readability | 15 | Contact info, standard headings, bullets, dates, length, no tables |

**AI-writing likelihood** combines six stylistic signals: stock vocabulary ("spearheaded", "seamless", "proven track record"), uniform sentence length, ", ensuring …" endings, low specificity, ornate bullet openers, and em-dashes / rule-of-three lists. It is a pattern check, not proof of authorship.

## Tailoring

**Raise ATS score** rewrites the resume in the browser and shows the score before and after.

- Standard headings, a summary built from the dates and quantified bullets already on the resume, and stronger verb openers
- The posting's wording when a bullet already describes that work (a faster page load can be named "web performance")
- Skills you check yourself, added only to the Skills list

Employers, dates, degrees, and numbers are left as written. A skill is not inserted unless the resume already shows that work, or you check it. Read the draft before using it.

## Layout

- `js/parse.js`: resume sections and bullets, job-description structure, years, education
- `js/skills.js`: skill dictionary and matcher
- `js/ats.js`: ATS scoring
- `js/optimize.js`: resume draft that raises the ATS score
- `js/ai-detect.js`: AI-writing signals and plain-language rewrite drafts
- `js/recommend.js`: prioritized recommendations and weak-bullet review
- `js/main.js`: UI
