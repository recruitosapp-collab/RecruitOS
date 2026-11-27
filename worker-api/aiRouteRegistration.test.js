import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenant = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const baseEnv = {
  RECRUITOS_TENANT_ID: tenant,
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SECRET_KEY: 'test-only-service-key-not-real',
};

test('AI generation is claimed even while its Worker flag is off', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate', method: 'POST', env: baseEnv, tenantId: tenant,
  });
  assert.equal(result.group, 'ai-generation');
  assert.equal(result.ready, false);
  assert.ok(result.missingBindings.includes('RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED'));
});

test('AI generation route claims every method so unsupported methods cannot fall through', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate', method: 'GET', env: {
      ...baseEnv,
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_WORKER_AI_CONSENT_ENABLED: 'true',
      RECRUITOS_WORKER_AI_BILLING_RPC_VERSION: '20261127170000',
      GEMINI_API_KEY: 'test-only-gemini-key-not-real',
    }, tenantId: tenant,
  });
  assert.equal(result.group, 'ai-generation');
  assert.equal(result.ready, true);
});

test('enabled AI generation fails closed when Gemini, consent or durable RPC version is missing', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/ai/generate', method: 'POST', env: {
      ...baseEnv, RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    }, tenantId: tenant,
  });
  assert.equal(result.ready, false);
  assert.deepEqual(result.missingBindings, [
    'GEMINI_API_KEY',
    'RECRUITOS_WORKER_AI_CONSENT_ENABLED',
    'RECRUITOS_WORKER_AI_BILLING_RPC_VERSION',
  ]);
});

test('AI route is not proxied to the legacy Render API while its Worker flag is off', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls++; throw new Error('upstream must not be called'); };
  try {
    const response = await worker.fetch(new Request('https://recruitos.recruitos-app.workers.dev/api/ai/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task: 'jd', prompt: 'Test' }),
    }), { ...baseEnv, ASSETS: { fetch: async () => new Response('asset') } });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).routeGroup, 'ai-generation');
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('unsupported AI generation method returns 405 from Worker handler without upstream access', async () => {
  const response = await worker.fetch(new Request('https://recruitos.recruitos-app.workers.dev/api/ai/generate', {
    method: 'GET',
  }), {
    ...baseEnv,
    RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_AI_CONSENT_ENABLED: 'true',
    RECRUITOS_WORKER_AI_BILLING_RPC_VERSION: '20261127170000',
    GEMINI_API_KEY: 'test-only-gemini-key-not-real',
    ASSETS: { fetch: async () => new Response('asset') },
  });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('Allow'), null);
});
