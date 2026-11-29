import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenant = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const prod = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'service-key',
  RECRUITOS_TENANT_ID: tenant,
};
const sandbox = {
  CASHFREE_ENV: 'sandbox',
  CASHFREE_CLIENT_ID: 'sandbox-id',
  CASHFREE_CLIENT_SECRET: 'sandbox-secret',
  CASHFREE_WEBHOOK_SECRET: 'sandbox-webhook-secret',
};
const flag = 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED';

test('Cashfree routes are reserved but disabled by default', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/checkout',
    method: 'POST',
    env: prod,
  });
  assert.equal(result.group, 'cashfree-billing');
  assert.equal(result.enabled, false);
  assert.equal(result.ready, false);
});

test('Cashfree sandbox routes require explicit flag, sandbox mode and all dedicated credentials', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/checkout',
    method: 'POST',
    env: { ...prod, ...sandbox, [flag]: 'true' },
  });
  assert.equal(result.ready, true);
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: { ...prod, CASHFREE_ENV: 'sandbox', CASHFREE_CLIENT_ID: 'id', CASHFREE_CLIENT_SECRET: 'secret', [flag]: 'true' },
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('CASHFREE_WEBHOOK_SECRET'));
});

test('Cashfree webhook signing secret must be distinct from the API client secret', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: { ...prod, ...sandbox, CASHFREE_WEBHOOK_SECRET: 'sandbox-secret', [flag]: 'true' },
  });
  assert.equal(result.ready, false);
  assert.ok(result.invalidBindings.includes('CASHFREE_WEBHOOK_SECRET_MUST_BE_DISTINCT'));
});

test('Cashfree production mode is rejected even when live-looking credentials exist', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/checkout',
    method: 'POST',
    env: { ...prod, ...sandbox, CASHFREE_ENV: 'production', [flag]: 'true' },
  });
  assert.equal(result.ready, false);
  assert.ok(result.invalidBindings.includes('CASHFREE_ENV_MUST_BE_SANDBOX'));
});

test('Cashfree route family exposes only its explicit methods and rejects nested paths', () => {
  const env = { ...prod, ...sandbox, [flag]: 'true' };
  for (const [pathname, method, allowed] of [
    ['/api/billing/cashfree/checkout', 'POST', true],
    ['/api/billing/cashfree/ai-topups', 'POST', true],
    ['/api/billing/cashfree/webhook', 'POST', true],
    ['/api/billing/cashfree/checkout', 'GET', false],
    ['/api/billing/cashfree/unknown', 'POST', false],
  ]) {
    const result = resolveEnabledRouteConfig({ pathname, method, env });
    assert.equal(result.group, 'cashfree-billing');
    assert.equal(result.methodAllowed, allowed);
  }
});
