import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const previewHost = 'https://codex-cashfree-sandbox.recruitos-app.workers.dev';
const previewIsolationEnv = {
  RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
  RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
  RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
  RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
  RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
  RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
  RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: JSON.stringify({
    previewProjectRef: 'aaaaaaaaaaaaaaaaaaaa',
    previewTenantId: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    productionProjectRef: 'bbbbbbbbbbbbbbbbbbbb',
    productionTenantId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    version: 1,
  }),
};

test('disabled Worker checkout and top-up routes remain reserved and never fall through to Render', async () => {
  for (const pathname of ['/api/billing/cashfree/checkout', '/api/billing/cashfree/ai-topups']) {
    const response = await worker.fetch(new Request(previewHost + pathname, { method: 'POST' }), {
      ...previewIsolationEnv,
    });
    assert.equal(response.status, 501, pathname);
    assert.equal((await response.json()).code, 'CASHFREE_ROUTES_DISABLED', pathname);
  }
});

test('Preview webhook fallback is blocked until database and tenant isolation are proven', async () => {
  const tenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const originalFetch = globalThis.fetch;
  let forwardedRequest = null;
  globalThis.fetch = async (request) => {
    forwardedRequest = request;
    return Response.json({ ok: true, runtime: 'sandbox-node-fallback' });
  };

  try {
    const rawBody = '{"type":"PAYMENT_SUCCESS","data":{"order":{"order_id":"sandbox-order"}}}';
    const response = await worker.fetch(new Request(previewHost + '/api/billing/cashfree/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: rawBody,
    }), {
      RECRUITOS_PREVIEW_TENANT_ID: tenantId,
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.recruitos.test',
      RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.recruitos.test',
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'false',
    });

    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.equal(forwardedRequest, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('global legacy fallback kill switch still blocks the disabled Node-parity webhook', async () => {
  const response = await worker.fetch(new Request(previewHost + '/api/billing/cashfree/webhook', {
    method: 'POST',
    body: '{}',
  }), {
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
    RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: JSON.stringify({
      previewProjectRef: 'aaaaaaaaaaaaaaaaaaaa',
      previewTenantId: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      productionProjectRef: 'bbbbbbbbbbbbbbbbbbbb',
      productionTenantId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      version: 1,
    }),
    RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.recruitos.test',
    RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.recruitos.test',
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  });
  assert.equal(response.status, 501);
  assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
});

test('enabled Cashfree routes fail closed before repository or provider construction when sandbox secrets are absent', async () => {
  const response = await worker.fetch(new Request(previewHost + '/api/billing/cashfree/webhook', { method: 'POST', body: '{}' }), {
    ...previewIsolationEnv,
    RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
});

test('Preview refuses any Production Cashfree bindings before handling a sandbox webhook', async () => {
  const response = await worker.fetch(new Request(previewHost + '/api/billing/cashfree/webhook', { method: 'POST', body: '{}' }), {
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    CASHFREE_ENV: 'sandbox',
    CASHFREE_CLIENT_ID: 'production-sandbox-id',
    CASHFREE_CLIENT_SECRET: 'production-sandbox-secret',
    CASHFREE_WEBHOOK_SECRET: 'production-hook-secret',
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'PREVIEW_PRODUCTION_CASHFREE_BINDINGS_PRESENT');
});
