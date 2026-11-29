import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const host = 'recruitos.recruitos-app.workers.dev';
const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';

test('AI consent management is reserved in the Worker and disabled by default', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('AI consent must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/ai/consent'), {
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false',
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'AI_CONSENT_ROUTES_DISABLED');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled AI consent route fails closed when tenant-bound Supabase is absent', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('missing storage must fail before network'); };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/ai/consent'), {
      RECRUITOS_WORKER_AI_CONSENT_ROUTES_ENABLED: 'true',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.routeGroup, 'ai-consent');
    assert.ok(body.missingBindings.includes('SUPABASE_URL'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Gemini model discovery fails closed without the server-side Gemini secret', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('missing Gemini key must fail before provider'); };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/ai/models'), {
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: tenantId,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.routeGroup, 'ai-generation');
    assert.ok(body.missingBindings.includes('GEMINI_API_KEY'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('bounded TXT resume extraction is reserved and disabled by default', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('resume extraction must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/ai/extract-resume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: 'resume.txt', dataUrl: 'data:text/plain;base64,QQ==' }),
    }), {
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false',
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'WORKER_AI_BILLING_ROUTE_DISABLED');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});
