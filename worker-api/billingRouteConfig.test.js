import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const PRODUCTION = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
const CASHFREE = {
  CASHFREE_ENV: 'sandbox',
  CASHFREE_CLIENT_ID: 'sandbox-client-id',
  CASHFREE_CLIENT_SECRET: 'sandbox-client-secret',
  RECRUITOS_BILLING_RETURN_URL: 'https://app.recruitos.example/billing/return?order_id={order_id}',
  RECRUITOS_BILLING_WEBHOOK_URL: 'https://recruitos.recruitos-app.workers.dev/api/billing/cashfree/webhook',
};

test('subscription reads are tenant-scoped and do not require Cashfree credentials', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'GET',
    env: { ...PRODUCTION, RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true' },
  });
  assert.equal(config.group, 'billing-lifecycle');
  assert.equal(config.ready, true);
});

test('subscription checkout requires explicit Cashfree sandbox mode and both credentials', () => {
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: { ...PRODUCTION, RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true' },
  });
  assert.ok(missing.missingBindings.includes('CASHFREE_ENV'));
  assert.ok(missing.missingBindings.includes('CASHFREE_CLIENT_ID'));
  assert.ok(missing.missingBindings.includes('CASHFREE_CLIENT_SECRET'));
  assert.equal(missing.ready, false);

  const ready = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: { ...PRODUCTION, ...CASHFREE, RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true' },
  });
  assert.equal(ready.ready, true);
});

test('production Cashfree mode is rejected even when credentials are present', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: {
      ...PRODUCTION,
      CASHFREE_ENV: 'production',
      CASHFREE_CLIENT_ID: 'production-client-id',
      CASHFREE_CLIENT_SECRET: 'production-client-secret',
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
    },
  });
  assert.ok(config.invalidBindings.includes('CASHFREE_ENV'));
  assert.equal(config.ready, false);
});

test('Cashfree webhooks are tenantless and resolve tenant only from the verified durable order', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: {
      SUPABASE_URL: PRODUCTION.SUPABASE_URL,
      SUPABASE_SECRET_KEY: PRODUCTION.SUPABASE_SECRET_KEY,
      ...CASHFREE,
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
    },
  });
  assert.equal(config.group, 'cashfree-webhook');
  assert.equal(config.ready, true);
  assert.ok(!config.missingBindings.includes('RECRUITOS_TENANT_ID'));
});

test('Preview subscription checkout is disabled because Preview webhooks are not accepted', () => {
  const env = {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
  };
  const config = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env,
    isPreview: true,
  });
  assert.equal(config.ready, false);
  assert.ok(config.invalidBindings.includes('CASHFREE_PREVIEW_CHECKOUT_DISABLED'));
});

test('billing reads and owner credit mutation routes are separate, gated route groups', () => {
  const read = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-ledger',
    method: 'GET',
    env: { ...PRODUCTION, RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' },
  });
  assert.equal(read.group, 'billing-read');
  assert.equal(read.ready, true);

  const refund = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-credits/refund',
    method: 'POST',
    env: PRODUCTION,
  });
  assert.equal(refund.group, 'ai-credit-refund');
  assert.equal(refund.enabled, false);

  const adjustment = resolveEnabledRouteConfig({
    pathname: '/api/billing/ai-credits/admin-adjustment',
    method: 'POST',
    env: PRODUCTION,
  });
  assert.equal(adjustment.group, 'ai-credit-adjustment');
  assert.equal(adjustment.enabled, false);
});

test('unknown billing paths stay reserved instead of falling through to Render', () => {
  const config = resolveEnabledRouteConfig({
    pathname: '/api/billing/unknown-provider-action',
    method: 'POST',
    env: PRODUCTION,
  });
  assert.equal(config.group, 'ai-billing-reserved');
  assert.equal(config.enabled, false);
});
