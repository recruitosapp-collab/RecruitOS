import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenant = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const base = { tenantId: tenant, env: {
  RECRUITOS_TENANT_ID: tenant,
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_SECRET_KEY: 'test-only-service-key-not-real',
} };

test('AI usage route is always claimed by durable billing and never by the legacy proxy', () => {
  const result = resolveEnabledRouteConfig({ ...base, pathname: '/api/ai/usage', method: 'GET' });
  assert.equal(result.group, 'billing-lifecycle');
  assert.equal(result.ready, false);
  assert.ok(result.missingBindings.includes('RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED'));
});

test('billing lifecycle endpoints are claimed while disabled and never use legacy billing JSON', () => {
  const result = resolveEnabledRouteConfig({ ...base, pathname: '/api/billing/subscription', method: 'POST' });
  assert.equal(result.group, 'billing-lifecycle');
  assert.equal(result.ready, false);
  assert.ok(result.missingBindings.includes('RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED'));
});

test('billing lifecycle requires the exact durable RPC version before dispatch', () => {
  const result = resolveEnabledRouteConfig({
    ...base, pathname: '/api/billing/entitlements', method: 'GET',
    env: { ...base.env, RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true' },
  });
  assert.equal(result.ready, false);
  assert.ok(result.missingBindings.includes('RECRUITOS_WORKER_AI_BILLING_RPC_VERSION'));
});

test('Cashfree order and webhook routes require explicit sandbox-only configuration', () => {
  const disabled = resolveEnabledRouteConfig({ ...base, pathname: '/api/billing/cashfree/order', method: 'POST' });
  assert.equal(disabled.group, 'cashfree');
  assert.equal(disabled.ready, false);
  const enabled = resolveEnabledRouteConfig({
    ...base, pathname: '/api/billing/cashfree/order', method: 'POST',
    env: {
      ...base.env,
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      CASHFREE_ENV: 'production',
      CASHFREE_CLIENT_ID: 'test-id',
      CASHFREE_CLIENT_SECRET: 'test-secret',
      CASHFREE_WEBHOOK_SECRET: 'test-webhook-secret',
      CASHFREE_API_VERSION: '2025-01-01',
      CASHFREE_RETURN_URL: 'https://recruitos.test/billing/return',
      CASHFREE_RETURN_ORIGIN: 'https://recruitos.test',
      RECRUITOS_BILLING_SANDBOX_CHECKOUT_ENABLED: 'true',
      RECRUITOS_BILLING_COMMERCIALS_APPROVED: 'true',
    },
  });
  assert.equal(enabled.ready, false);
  assert.ok(enabled.invalidBindings.includes('CASHFREE_ENV'));
});

test('disabled Worker billing route never proxies to Render', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls++; throw new Error('legacy upstream must not be called'); };
  try {
    const response = await worker.fetch(new Request('https://recruitos.recruitos-app.workers.dev/api/billing/subscription', { method: 'GET' }), {
      ...base.env, ASSETS: { fetch: async () => new Response('asset') },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).routeGroup, 'billing-lifecycle');
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
