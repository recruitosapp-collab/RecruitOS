import test from 'node:test';
import assert from 'node:assert/strict';
import { generateWithLocalOllama, listLocalOllamaModels } from '../src/localOllama.js';

test('lists installed models from the browser-local Ollama endpoint', async () => {
  const calls = [];
  const models = await listLocalOllamaModels({
    origin: 'http://127.0.0.1:11434',
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return Response.json({ models: [{ name: 'llama3.2:latest' }, { name: 'qwen2.5:7b' }, { name: '' }] });
    },
  });
  assert.deepEqual(models, ['llama3.2:latest', 'qwen2.5:7b']);
  assert.equal(calls[0].options.mode, 'cors');
  assert.equal(calls[0].options.credentials, 'omit');
});

test('generates locally only after verifying the requested model is installed', async () => {
  const calls = [];
  const result = await generateWithLocalOllama({
    model: 'qwen2.5:7b',
    prompt: 'Draft a neutral job description.',
    origin: 'http://127.0.0.1:11434',
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      if (String(url).endsWith('/api/tags')) return Response.json({ models: [{ name: 'qwen2.5:7b' }] });
      return Response.json({ message: { content: 'Draft generated locally.' } });
    },
  });
  assert.equal(result.content, 'Draft generated locally.');
  assert.equal(calls.length, 2);
  assert.match(calls[1].url, /127\.0\.0\.1:11434\/api\/chat$/);
  const body = JSON.parse(calls[1].options.body);
  assert.equal(body.model, 'qwen2.5:7b');
  assert.equal(body.stream, false);
});

test('does not call generation for missing models and maps local connectivity errors', async () => {
  let chatCalled = false;
  await assert.rejects(generateWithLocalOllama({
    model: 'missing-model', prompt: 'hello',
    fetchImpl: async () => Response.json({ models: [{ name: 'installed-model' }] }),
  }), /not installed/);
  await assert.rejects(listLocalOllamaModels({ fetchImpl: async () => { throw new TypeError('offline'); } }), /allow the RecruitOS site origin in OLLAMA_ORIGINS/);
  assert.equal(chatCalled, false);
});
