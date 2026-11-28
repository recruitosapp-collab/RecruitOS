import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const productionHost = 'recruitos.recruitos-app.workers.dev';
const previewHost = 'pr-123.recruitos.recruitos-app.workers.dev';
const productionTenantId = '11111111-1111-4111-8111-111111111111';
const previewTenantId = '22222222-2222-4222-8222-222222222222';

function noAssets() {
  return { fetch: async () => new Response('not found', { status: 404 }) };
}

async function withFetchStub(stub, run) {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (...args) => {
    calls += 1;
    return stub(...args);
  };
  try {
    await run(() => calls);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('explicit fallback disable blocks an unhandled production API route before any upstream fetch', async () => {
  await withFetchStub(async () => {
    throw new Error('legacy upstream must not be called');
  }, async calls => {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/not-yet-native'), {
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
    assert.equal(calls(), 0);
  });
});

test('fallback disable blocks an isolated preview API origin before any upstream fetch', async () => {
  await withFetchStub(async () => {
    throw new Error('preview upstream must not be called');
  }, async calls => {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native'), {
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://isolated-preview-api.example.test',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
    assert.equal(calls(), 0);
  });
});

test('enabled AI generation route fails closed on missing Gemini configuration before proxying', async () => {
  await withFetchStub(async () => {
    throw new Error('AI route must not proxy');
  }, async calls => {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }), {
      RECRUITOS_TENANT_ID: productionTenantId,
      SUPABASE_URL: 'https://supabase.example.test',
      SUPABASE_SECRET_KEY: 'synthetic-not-a-secret',
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
    assert.ok(body.missingBindings.includes('GEMINI_API_KEY'));
    assert.equal(calls(), 0);
  });
});

test('unsupported method for the AI generation path is rejected without proxying', async () => {
  await withFetchStub(async () => {
    throw new Error('unsupported AI method must not proxy');
  }, async calls => {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', {
      method: 'GET',
    }), {
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
    assert.equal(calls(), 0);
  });
});

test('legacy proxy remains available as an explicit rollback path when the guard is absent', async () => {
  await withFetchStub(async input => {
    assert.equal(String(input), 'https://legacy-api.example.test/api/rollback-check');
    return Response.json({ source: 'legacy-rollback-test' });
  }, async calls => {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/rollback-check'), {
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: noAssets(),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { source: 'legacy-rollback-test' });
    assert.equal(calls(), 1);
  });
});


test('public API and integration management paths never proxy when the Worker route flag is off', async () => {
  await withFetchStub(async () => {
    throw new Error('public API must never reach the legacy upstream');
  }, async calls => {
    for (const path of ['/api/v1', '/api/v1/candidates', '/api/integrations/api-keys', '/api/integrations/webhooks/events']) {
      const response = await worker.fetch(new Request('https://' + productionHost + path), {
        RECRUITOS_TENANT_ID: productionTenantId,
        RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
        ASSETS: noAssets(),
      });
      assert.equal(response.status, 501, path);
      assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED', path);
    }
    assert.equal(calls(), 0);
  });
});

test('encoded and case-variant public API paths are reserved from the legacy proxy', async () => {
  await withFetchStub(async () => {
    throw new Error('encoded public API path must never proxy');
  }, async calls => {
    for (const path of ['/api/%76%31/candidates', '/API/INTEGRATIONS/api-keys']) {
      const response = await worker.fetch(new Request('https://' + productionHost + path), {
        RECRUITOS_TENANT_ID: productionTenantId,
        RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
        ASSETS: noAssets(),
      });
      assert.equal(response.status, 501, path);
      assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED', path);
    }
    assert.equal(calls(), 0);
  });
});
