import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const productionHost = 'recruitos.recruitos-app.workers.dev';
const previewHost = 'pr-123.recruitos-app.workers.dev';
const TENANT = '9d2aa51c-c29c-4602-8d2c-60a19c482218';

test('disabled subscription routes are reserved and never fall through to Render', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('billing must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription'), {
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'false',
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

test('enabled subscription checkout fails closed before network calls when sandbox bindings are absent', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('missing sandbox config must stop before network'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription', {
      method: 'POST',
      headers: { Origin: 'https://' + productionHost, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'checkout', planVersionId: '11111111-1111-4111-8111-111111111111', idempotencyKey: 'test-checkout-0001' }),
    }), {
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: TENANT,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.routeGroup, 'billing-lifecycle');
    assert.ok(body.missingBindings.includes('CASHFREE_ENV'));
    assert.ok(body.missingBindings.includes('CASHFREE_CLIENT_ID'));
    assert.ok(body.missingBindings.includes('CASHFREE_CLIENT_SECRET'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Production Cashfree mode is rejected before a checkout request', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('production Cashfree must never be called'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription', {
      method: 'POST',
      headers: { Origin: 'https://' + productionHost, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'checkout', planVersionId: '11111111-1111-4111-8111-111111111111', idempotencyKey: 'test-checkout-0002' }),
    }), {
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: TENANT,
      CASHFREE_ENV: 'production',
      CASHFREE_CLIENT_ID: 'production-client-id',
      CASHFREE_CLIENT_SECRET: 'production-client-secret',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).routeGroup, 'billing-lifecycle');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Cashfree webhooks are rejected on Preview before tenant or storage resolution', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Preview must not contact Cashfree or Supabase'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/billing/cashfree/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }), {
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'CASHFREE_WEBHOOK_PREVIEW_DISABLED');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Cashfree webhook cannot accept a client-selected tenant', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/cashfree/webhook', {
    method: 'POST',
    headers: { 'x-recruitos-tenant-id': TENANT, 'Content-Type': 'application/json' },
    body: '{}',
  }), {
    SUPABASE_URL: 'https://recruitos-test.supabase.co',
    SUPABASE_SECRET_KEY: 'test-service-role-key',
    CASHFREE_ENV: 'sandbox',
    CASHFREE_CLIENT_ID: 'sandbox-client-id',
    CASHFREE_CLIENT_SECRET: 'sandbox-client-secret',
    RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
    ASSETS: { fetch: () => Response.error() },
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'TENANT_SELECTOR_NOT_ALLOWED');
});

test('disabled Cashfree webhook route is reserved and does not proxy', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('webhook must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/cashfree/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }), {
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'false',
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


test('Preview subscription checkout stays disabled even if Preview sandbox credentials are present', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Preview checkout is disabled'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/billing/subscription', {
      method: 'POST',
      headers: { Origin: 'https://' + previewHost, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'checkout', planVersionId: '11111111-1111-4111-8111-111111111111', idempotencyKey: 'preview-checkout-0001' }),
    }), {
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_CASHFREE_ENV: 'sandbox',
      RECRUITOS_PREVIEW_CASHFREE_CLIENT_ID: 'preview-sandbox-client',
      RECRUITOS_PREVIEW_CASHFREE_CLIENT_SECRET: 'preview-sandbox-secret',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_CASHFREE_BINDINGS_DISABLED');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('sandbox checkout requires safe return and webhook URLs before any Cashfree request', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('missing billing URLs must fail before Cashfree'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription', {
      method: 'POST',
      headers: { Origin: 'https://' + productionHost, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'checkout', planVersionId: '11111111-1111-4111-8111-111111111111', idempotencyKey: 'checkout-missing-urls' }),
    }), {
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: TENANT,
      CASHFREE_ENV: 'sandbox',
      CASHFREE_CLIENT_ID: 'sandbox-client-id',
      CASHFREE_CLIENT_SECRET: 'sandbox-client-secret',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.routeGroup, 'billing-lifecycle');
    assert.ok(body.missingBindings.includes('RECRUITOS_BILLING_RETURN_URL'));
    assert.ok(body.missingBindings.includes('RECRUITOS_BILLING_WEBHOOK_URL'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});
