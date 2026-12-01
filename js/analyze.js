import { scoreAts } from './ats.js';
import { detectAi } from './ai-detect.js';
import { recommend } from './recommend.js';

export function analyze(resumeText, jdText, options = {}) {
  const ats = scoreAts(resumeText, jdText, options);
  const ai = detectAi(resumeText);
  const advice = recommend(ats, ai);
  return { ats, ai, advice };
}
