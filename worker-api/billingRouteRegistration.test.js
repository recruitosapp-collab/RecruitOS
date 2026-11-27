import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const baseEnv = {
  RECRUITOS_TENANT_ID: tenantId,
  SUPABASE_URL: 'https://recruitos-staging.supabase.co',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
};

test('AI and billing paths never proxy to Render when Worker feature flags are disabled', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return new Response('{}', { status: 200 }); };
  try {
    for (const path of ['/api/ai/generate', '/api/ai/usage', '/api/billing/subscription', '/api/billing/invoices', '/api/billing/cashfree/webhook']) {
      const response = await worker.fetch(new Request('https://recruitos.recruitos-app.workers.dev' + path), baseEnv);
      assert.equal(response.status, 503, path);
      const body = await response.json();
      assert.equal(body.code, 'WORKER_AI_BILLING_ROUTE_DISABLED', path);
    }
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('subscription read/write route registration does not require Cashfree credentials', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('unexpected network'); };
  try {
    const env = { ...baseEnv, RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true' };
    const getResponse = await worker.fetch(new Request('https://recruitos.recruitos-app.workers.dev/api/billing/subscription'), env);
    assert.equal(getResponse.status, 401);
    const postResponse = await worker.fetch(new Request('https://recruitos.recruitos-app.workers.dev/api/billing/subscription', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start_trial' }),
    }), env);
    assert.equal(postResponse.status, 401);
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
