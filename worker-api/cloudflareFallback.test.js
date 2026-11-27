import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const productionHost = 'recruitos.recruitos-app.workers.dev';
const previewHost = 'pr-123.recruitos.recruitos-app.workers.dev';
const productionTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';

function noAssets() {
  return { fetch: async () => new Response('not found', { status: 404 }) };
}

test('explicit legacy-fallback disable blocks an unhandled production API route before upstream fetch', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('legacy upstream must not be called'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/not-yet-native'), {
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('legacy-fallback disable also blocks a configured isolated preview API origin', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('preview upstream must not be called'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/unregistered-preview-route'), {
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://isolated-preview-api.example.test',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI generation route requires Gemini configuration before dispatch and never proxies', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('AI route must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }), {
      RECRUITOS_TENANT_ID: productionTenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'test-only-service-key',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
    assert.ok(body.missingBindings.includes('GEMINI_API_KEY'));
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('AI generation remains Worker-owned when Gemini is configured but its sibling handler is not integrated', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('AI route must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }), {
      RECRUITOS_TENANT_ID: productionTenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'test-only-service-key',
      GEMINI_API_KEY: 'fake-test-key',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 501);
    const body = await response.json();
    assert.equal(body.code, 'WORKER_ROUTE_NOT_IMPLEMENTED');
    assert.equal(body.routeGroup, 'ai-generation');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('edge health remains available when all legacy API fallback is disabled', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('health must not use an upstream'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/edge-health'), {
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      service: 'recruitos-edge-api',
      runtime: 'cloudflare-workers',
      status: 'ok',
    });
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('rejects a tenant selector on the isolated preview host before route dispatch', async () => {
  const response = await worker.fetch(new Request('https://' + previewHost + '/api/workspace', {
    headers: { 'x-recruitos-tenant-id': productionTenantId },
  }), {
    RECRUITOS_TENANT_ID: productionTenantId,
    RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
    ASSETS: noAssets(),
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');
});
