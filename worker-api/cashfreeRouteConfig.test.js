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

test('checkout and top-up stay reserved while the disabled Worker webhook retains Node parity', () => {
  for (const pathname of ['/api/billing/cashfree/checkout', '/api/billing/cashfree/ai-topups']) {
    const result = resolveEnabledRouteConfig({ pathname, method: 'POST', env: prod });
    assert.equal(result.group, 'cashfree-billing');
    assert.equal(result.enabled, false);
    assert.equal(result.ready, false);
  }

  assert.equal(resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: prod,
  }), null);
});

test('encoded webhook paths remain captured as malformed while checkout stays reserved', () => {
  const malformed = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/%77ebhook',
    method: 'POST',
    env: prod,
  });
  assert.equal(malformed.group, 'cashfree-billing');
  assert.equal(malformed.enabled, false);
  assert.equal(malformed.pathSupported, false);
});

test('Cashfree sandbox routes require explicit flag, sandbox mode and required credentials', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/checkout',
    method: 'POST',
    env: { ...prod, ...sandbox, [flag]: 'true' },
  });
  assert.equal(result.ready, true);
  const missing = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env: { ...prod, CASHFREE_ENV: 'sandbox', CASHFREE_CLIENT_ID: 'id', [flag]: 'true' },
  });
  assert.equal(missing.ready, false);
  assert.ok(missing.missingBindings.includes('CASHFREE_CLIENT_SECRET'));
});

test('Cashfree webhook route can use the required API client secret when no override is configured', () => {
  const env = { ...prod, ...sandbox, [flag]: 'true' };
  delete env.CASHFREE_WEBHOOK_SECRET;
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/webhook',
    method: 'POST',
    env,
  });
  assert.equal(result.ready, true);
  assert.equal(result.missingBindings.length, 0);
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


test('tenant-scoped Cashfree order status is reserved while disabled and needs only database bindings', () => {
  const orderId = 'rco_123e4567-e89b-42d3-a456-426614174001';
  const pathname = '/api/billing/cashfree/orders/' + orderId;
  const disabled = resolveEnabledRouteConfig({ pathname, method: 'GET', env: prod });
  assert.equal(disabled.group, 'cashfree-billing');
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.pathSupported, true);
  assert.equal(disabled.ready, false);
  const enabled = resolveEnabledRouteConfig({ pathname, method: 'GET', env: { ...prod, [flag]: 'true' } });
  assert.equal(enabled.group, 'cashfree-billing');
  assert.equal(enabled.ready, true);
  assert.deepEqual(enabled.missingBindings, []);
  const wrongMethod = resolveEnabledRouteConfig({ pathname, method: 'POST', env: { ...prod, [flag]: 'true' } });
  assert.equal(wrongMethod.pathSupported, true);
  assert.equal(wrongMethod.methodAllowed, false);
  const malformed = resolveEnabledRouteConfig({
    pathname: '/api/billing/cashfree/orders/not-an-order', method: 'GET', env: { ...prod, [flag]: 'true' },
  });
  assert.equal(malformed.pathSupported, false);
});

