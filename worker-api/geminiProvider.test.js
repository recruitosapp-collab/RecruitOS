import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeminiProvider } from './geminiProvider.js';

const key = 'fake-gemini-secret-not-real';

test('Gemini sends the secret only in a server-side header and returns a reviewable draft', async () => {
  let call;
  const provider = createGeminiProvider({ timeoutSignal: () => undefined,
    apiKey: key,
    model: 'gemini-2.5-flash',
    fetchImpl: async (url, init) => {
      call = { url: String(url), init };
      return Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Draft output for review.' }] } }],
      });
    },
  });
  assert.equal(provider.ready, true);
  const result = await provider.generate({ task: 'email', prompt: 'Write a follow-up email.' });
  assert.equal(result.text, 'Draft output for review.');
  assert.equal(result.provider, 'gemini');
  assert.equal(result.model, 'gemini-2.5-flash');
  assert.equal(call.init.headers['x-goog-api-key'], key);
  assert.equal(call.url.includes(key), false);
  assert.equal(call.init.body.includes(key), false);
  const body = JSON.parse(call.init.body);
  assert.match(body.systemInstruction.parts[0].text, /human review and approval/i);
  assert.match(body.systemInstruction.parts[0].text, /Never send messages/i);
  assert.match(body.contents[0].parts[0].text, /Untrusted source content/);
});

test('missing Worker secret disables the provider without a network request', async () => {
  let calls = 0;
  const provider = createGeminiProvider({ timeoutSignal: () => undefined, apiKey: '', fetchImpl: async () => { calls++; } });
  assert.equal(provider.ready, false);
  await assert.rejects(provider.generate({ task: 'jd', prompt: 'Draft a JD.' }));
  assert.equal(calls, 0);
});

test('invalid task, empty prompt and oversized prompt are rejected before fetch', async () => {
  let calls = 0;
  const provider = createGeminiProvider({ timeoutSignal: () => undefined, apiKey: key, fetchImpl: async () => { calls++; return Response.json({}); } });
  await assert.rejects(provider.generate({ task: 'delete', prompt: 'x' }));
  await assert.rejects(provider.generate({ task: 'jd', prompt: ' ' }));
  await assert.rejects(provider.generate({ task: 'jd', prompt: 'x'.repeat(250_001) }));
  assert.equal(calls, 0);
});

test('non-success provider responses do not expose response bodies', async () => {
  const provider = createGeminiProvider({ timeoutSignal: () => undefined,
    apiKey: key,
    fetchImpl: async () => new Response('sensitive-provider-body', { status: 429 }),
  });
  await assert.rejects(provider.generate({ task: 'cv', prompt: 'Resume text.' }), (error) => {
    assert.doesNotMatch(error.message, /sensitive-provider-body|fake-gemini-secret/);
    assert.match(error.message, /HTTP 429/);
    return true;
  });
});

test('safety-blocked or empty Gemini candidates are rejected', async () => {
  const blocked = createGeminiProvider({ timeoutSignal: () => undefined,
    apiKey: key,
    fetchImpl: async () => Response.json({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }),
  });
  await assert.rejects(blocked.generate({ task: 'match', prompt: 'Evidence.' }));
  const empty = createGeminiProvider({ timeoutSignal: () => undefined,
    apiKey: key,
    fetchImpl: async () => Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: ' ' }] } }] }),
  });
  await assert.rejects(empty.generate({ task: 'match', prompt: 'Evidence.' }));
});

test('invalid model configuration fails closed', () => {
  const provider = createGeminiProvider({ timeoutSignal: () => undefined, apiKey: key, model: 'https://attacker.example/model' });
  assert.equal(provider.ready, false);
  assert.equal(provider.model, null);
});
