import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DOWNLOAD_MODELS, freeTextModels, modelKind } from '../js/ai-edit.js';

test('the free model list keeps text models and drops paid, audio, and alias entries', () => {
  const models = freeTextModels({
    data: [
      { id: 'google/gemma-4-31b-it:free', name: 'Google: Gemma 4 31B (free)', context_length: 262144, architecture: { output_modalities: ['text'] } },
      { id: 'openrouter/free', name: 'Free Models Router', context_length: 200000, architecture: { output_modalities: ['text'] } },
      { id: '~z-ai/glm-latest:free', name: 'GLM Latest (free)', context_length: 1000, architecture: { output_modalities: ['text'] } },
      { id: 'google/lyria-3-pro-preview', name: 'Lyria 3 Pro', context_length: 1000, architecture: { output_modalities: ['audio'] } },
      { id: 'openai/gpt-4o', name: 'GPT-4o', context_length: 128000, pricing: { prompt: '0.000005', completion: '0.000015' }, architecture: { output_modalities: ['text'] } },
      { id: 'scaledown/toolcall:free', name: 'Toolcall (free)', context_length: 1000, architecture: { output_modalities: ['text'] } },
    ],
  });
  assert.deepEqual(models.map((m) => m.id), ['openrouter/free', 'google/gemma-4-31b-it:free']);
  assert.equal(models[1].label, 'Google: Gemma 4 31B');
});

test('downloaded models are local WebLLM ids, separate from remote models', () => {
  assert.ok(DOWNLOAD_MODELS.length >= 3);
  for (const model of DOWNLOAD_MODELS) {
    assert.equal(model.id.includes('/'), false);
    assert.equal(modelKind(`mlc:${model.id}`), 'download');
  }
  assert.equal(modelKind('local'), 'builtin');
  assert.equal(modelKind('device'), 'device');
  assert.equal(modelKind('google/gemma-4-31b-it:free'), 'remote');
});
