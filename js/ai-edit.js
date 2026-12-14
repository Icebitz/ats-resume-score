/**
 * Resume edits. The built-in editor, the browser's on-device model, and a
 * downloaded WebLLM model keep the text local. A selected OpenRouter model is
 * called with the user's own key, which sends the resume and job description there.
 */

export const WEBLLM_URL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/lib/index.js';

/** Small instruction models from the WebLLM 0.2.89 catalog. Sizes are the GPU memory they need. */
export const DOWNLOAD_MODELS = [
  { id: 'Llama-3.2-1B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 1B', size: '0.9 GB' },
  { id: 'Qwen3-0.6B-q4f16_1-MLC', label: 'Qwen3 0.6B', size: '1.4 GB' },
  { id: 'SmolLM2-1.7B-Instruct-q4f16_1-MLC', label: 'SmolLM2 1.7B', size: '1.8 GB' },
  { id: 'gemma-2-2b-it-q4f16_1-MLC', label: 'Gemma 2 2B', size: '1.9 GB' },
  { id: 'Llama-3.2-3B-Instruct-q4f16_1-MLC', label: 'Llama 3.2 3B', size: '2.3 GB' },
];

export function modelKind(id) {
  if (!id || id === 'local') return 'builtin';
  if (id === 'device') return 'device';
  if (String(id).startsWith('mlc:')) return 'download';
  return 'remote';
}

export const MODEL_CATALOG = 'https://openrouter.ai/api/v1/models';

export const FALLBACK_MODELS = [
  { id: 'openrouter/free', label: 'Free model router', context: 200000 },
  { id: 'google/gemma-4-31b-it:free', label: 'Gemma 4 31B', context: 262144 },
  { id: 'google/gemma-4-26b-a4b-it:free', label: 'Gemma 4 26B', context: 262144 },
  { id: 'z-ai/glm-5.3:free', label: 'GLM 5.3', context: 1048576 },
  { id: 'nvidia/nemotron-3.5-lightning:free', label: 'Nemotron 3.5 Lightning', context: 1000000 },
  { id: 'nvidia/nemotron-3-ultra-550b-a55b:free', label: 'Nemotron 3 Ultra', context: 1000000 },
  { id: 'recursive/flint-v1.1:free', label: 'Flint 1.1', context: 262144 },
  { id: 'meta/muse-ember-1.1:free', label: 'Muse Ember 1.1', context: 1048576 },
  { id: 'liquid/lfm-3-1.7b:free', label: 'LFM3 1.7B', context: 262144 },
];

const NUMBER_RE = /\d+(?:\.\d+)?/g;

export function numbersIn(text) {
  return text.match(NUMBER_RE) || [];
}

export function keepsFacts(source, next) {
  const allowed = new Set(numbersIn(source));
  if (numbersIn(next).some((n) => !allowed.has(n))) return false;
  const name = String(source || '').split('\n').map((line) => line.trim()).find(Boolean);
  if (name && !next.includes(name)) return false;
  const sourceWords = source.trim().split(/\s+/).length;
  const nextWords = next.trim().split(/\s+/).length;
  if (sourceWords >= 40 && nextWords < sourceWords * 0.55) return false;
  return true;
}

const SYSTEM = [
  'You edit a resume the user already wrote.',
  'Keep every employer, school, job title, date, and number exactly as written.',
  'Do not add employers, schools, degrees, dates, or numbers.',
  'Do not add a skill unless that word is already in the resume or the user instruction names it.',
  'Return only the resume text, with the same section headings.',
].join(' ');

export function freeTextModels(catalog) {
  const list = Array.isArray(catalog) ? catalog : catalog?.data || [];
  const models = [];
  for (const item of list) {
    const id = String(item?.id || '');
    if (!id || id.startsWith('~')) continue;
    const free = id === 'openrouter/free' || id.endsWith(':free');
    if (!free) continue;
    const outs = item.architecture?.output_modalities || ['text'];
    if (!outs.includes('text')) continue;
    const blob = `${id} ${item.name || ''}`.toLowerCase();
    if (/lyria|whisper|tts|embed|rerank|moderation|toolcall/.test(blob)) continue;
    models.push({
      id,
      label: String(item.name || id).replace(/\s*\(free\)\s*/i, '').trim(),
      context: Number(item.context_length) || 0,
    });
  }
  models.sort((a, b) => Number(b.id === 'openrouter/free') - Number(a.id === 'openrouter/free') || a.label.localeCompare(b.label));
  return models;
}

export async function fetchFreeModels() {
  const res = await fetch(MODEL_CATALOG);
  if (!res.ok) throw new Error(`Model list failed (${res.status})`);
  const models = freeTextModels(await res.json());
  if (!models.length) throw new Error('No free text models');
  return models;
}

export function resumeInstruction(resume, jd, instruction) {
  return `Job description:\n${String(jd || '').slice(0, 4000)}\n\nInstruction:\n${instruction}\n\nResume:\n${resume}`;
}

let downloaded = null;
let downloadedId = '';

export async function reviseWithDownload(modelId, resume, jd, instruction, onProgress) {
  if (typeof navigator === 'undefined' || !navigator.gpu) {
    throw new Error('This browser cannot run a downloaded model. Chrome or Edge with WebGPU is required.');
  }
  if (!downloaded || downloadedId !== modelId) {
    if (downloaded?.unload) {
      await downloaded.unload();
      downloaded = null;
    }
    onProgress?.('Loading the model runtime…');
    const { CreateMLCEngine } = await import(WEBLLM_URL);
    downloaded = await CreateMLCEngine(modelId, {
      initProgressCallback: (report) => onProgress?.(report?.text || 'Downloading the model…'),
    });
    downloadedId = modelId;
  }
  onProgress?.('Updating the resume on this device…');
  const reply = await downloaded.chat.completions.create({
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: resumeInstruction(resume, jd, instruction) },
    ],
    temperature: 0.2,
  });
  downloaded.resetChat?.();
  const text = cleanModelText(reply?.choices?.[0]?.message?.content || '');
  if (!text || !keepsFacts(resume, text)) return null;
  return text;
}

export async function reviseWithRemote(model, apiKey, resume, jd, instruction) {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: resumeInstruction(resume, jd, instruction) },
      ],
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Model request failed (${res.status})`);
  const text = cleanModelText(data?.choices?.[0]?.message?.content || '');
  if (!text || !keepsFacts(resume, text)) return null;
  return text;
}

export async function modelState() {
  const LM = globalThis.LanguageModel || globalThis.ai?.languageModel;
  if (!LM) return 'unavailable';
  try {
    if (typeof LM.availability === 'function') {
      const status = await LM.availability();
      if (status === 'available' || status === 'readily') return 'ready';
      return status || 'unavailable';
    }
    if (typeof LM.capabilities === 'function') {
      const caps = await LM.capabilities();
      return caps?.available === 'readily' || caps?.available === 'available' ? 'ready' : (caps?.available || 'unavailable');
    }
  } catch { /* the browser has no model session */ }
  return 'unavailable';
}

export async function reviseWithModel(resume, jd, instruction) {
  const LM = globalThis.LanguageModel || globalThis.ai?.languageModel;
  if (!LM || typeof LM.create !== 'function') throw new Error('No on-device model');
  const session = await LM.create({
    initialPrompts: [{ role: 'system', content: SYSTEM }],
    systemPrompt: SYSTEM,
  });
  try {
    const prompt = resumeInstruction(resume, jd, instruction);
    const raw = session.prompt ? await session.prompt(prompt) : await session.promptStreaming?.(prompt);
    const text = cleanModelText(typeof raw === 'string' ? raw : String(raw || ''));
    if (!text || !keepsFacts(resume, text)) return null;
    return text;
  } finally {
    session.destroy?.();
  }
}

function cleanModelText(text) {
  return text.replace(/^\s*```[a-z]*\n?/i, '').replace(/\n?```\s*$/i, '').trim();
}

export function localRevise(text, prompt) {
  let next = String(text || '').replace(/\r\n?/g, '\n');
  const notes = [];
  const quoted = [...String(prompt || '').matchAll(/["“](.+?)["”]/g)].map((m) => m[1].trim()).filter(Boolean);

  if (/\b(remove|delete|drop)\b/i.test(prompt)) {
    for (const phrase of quoted) {
      if (!next.includes(phrase)) continue;
      next = next.split('\n').filter((line) => !line.includes(phrase)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
      notes.push(`Removed “${phrase}”.`);
    }
  }

  const replace = String(prompt || '').match(/\b(?:change|replace|rename)\s+["“](.+?)["”]\s+(?:to|with)\s+["“](.+?)["”]/i);
  if (replace && next.includes(replace[1])) {
    const [, from, to] = replace;
    const allowed = new Set(numbersIn(next));
    const invented = numbersIn(to).some((n) => !allowed.has(n));
    if (!invented) {
      next = next.split(from).join(to);
      notes.push(`Updated “${from}”.`);
    } else {
      notes.push(`Left “${from}” unchanged because the new wording adds a number.`);
    }
  }

  if (/\b(shorter|shorten|concise|tighter)\b/i.test(prompt)) {
    let shortened = 0;
    next = next.split('\n').map((line) => {
      const mark = line.match(/^(\s*(?:[-*•]|\u2022)\s+)(.+)/);
      if (!mark) return line;
      const words = mark[2].split(/\s+/);
      if (words.length < 28) return line;
      shortened += 1;
      const cut = words.slice(0, 22).join(' ').replace(/[,:;]\s*$/, '');
      return `${mark[1]}${cut}.`;
    }).join('\n');
    if (shortened) notes.push(`Shortened ${shortened} long bullet${shortened === 1 ? '' : 's'}.`);
  }

  if (!notes.length) notes.push('No remove, replace, or shorten instruction matched. The on-device model is not available in this browser.');
  return { text: next.trim(), notes };
}
