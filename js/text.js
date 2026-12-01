// Text utilities shared by the scoring modules.
// normalize() only performs 1:1 character substitutions so that match indices
// found on normalized text can be mapped straight back onto the original text.

export const STOPWORDS = new Set(`a about above after again against all am an and any are as at be because been
before being below between both but by can could did do does doing down during each few for from further had has
have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself
no nor not now of off on once only or other our ours ourselves out over own same she should so some such than that
the their theirs them themselves then there these they this those through to too under until up very was we were
what when where which while who whom why will with would you your yours yourself yourselves etc via per within
across among upon also may might must shall us e.g i.e eg ie`.split(/\s+/));

// Words that are common in job descriptions but carry no matching value on their own.
export const GENERIC = new Set(`ability able experience experienced years year work working works team teams skill
skills knowledge understanding including include includes role roles company companies candidate candidates job jobs
position positions responsibility responsibilities requirement requirements required require requires preferred
qualification qualifications plus excellent good great using use used new help helping opportunity opportunities
environment well high highly level levels related field fields equivalent degree must will can need needs want looking
join based benefits benefit salary culture mission world people best make making ensure ensuring support supporting
day days time full part apply application location remote hybrid office equal employer status gender race disability
veteran orientation religion national origin age protected applicants applicant ideal ideally minimum basic bonus
nice key strong solid proven demonstrated effective exceptional outstanding deep familiarity familiar comfortable
passion passionate love thrive self motivated driven fast paced dynamic like others other one two three four five six
seven eight nine ten first etc around many much every each currently today successful success hands ownership own
owning closely close partner partners partnering partnered collaborate collaborating collaboration cross functional
deliver delivering build building develop developing create creating manage managing lead leading drive driving
provide providing maintain maintaining improve improving responsible various multiple different relevant similar
preferably year's yrs plus will would should could what who our you your we they their work-life`.split(/\s+/));

const MAP_CHARS = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u2013': '-', '\u2014': '-', '\u00a0': ' ' };

export function normalize(text) {
  return String(text || '')
    .replace(/[\u2018\u2019\u201c\u201d\u2013\u2014\u00a0]/g, (c) => MAP_CHARS[c])
    .toLowerCase();
}

export function tokenize(text) {
  return normalize(text).match(/[a-z0-9][a-z0-9+#]*(?:\.[a-z0-9]+)*/g) || [];
}

export function stem(word) {
  let w = word;
  if (w.length <= 3 || /[^a-z]/.test(w)) return w;
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('ing') && w.length > 5) w = w.slice(0, -3);
  else if (w.endsWith('ed') && w.length > 4) w = w.slice(0, -2);
  else if (/(ss|x|ch|sh)es$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (/([b-df-hj-np-tv-z])\1$/.test(w) && !/(ll|ss|zz)$/.test(w)) w = w.slice(0, -1);
  if (w.endsWith('e') && w.length > 4) w = w.slice(0, -1);
  return w;
}

export function stems(text) {
  return tokenize(text).map(stem);
}

export function wordCount(text) {
  return (String(text || '').match(/[A-Za-z0-9][\w'+#.-]*/g) || []).length;
}

export function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

// Linear map of v from [a, b] onto [0, 1], clamped. Works for a > b too.
export function ramp(v, a, b) {
  return clamp((v - a) / (b - a));
}

export const BULLET_RE = /^\s*(?:[-*\u2022\u25aa\u25e6\u2023\u25cf\u25a0\u2043\u2013\u2014>\u27a2\u2192]|\d{1,2}[.)])\s+/;

export function stripBullet(line) {
  return line.replace(BULLET_RE, '').trim();
}

export function splitSentences(text) {
  return String(text)
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"(])/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function mean(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;
}

export function stdev(arr) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / (arr.length - 1));
}
