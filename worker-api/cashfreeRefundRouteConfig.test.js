import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenant = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const baseEnv = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-only-service-key',
  RECRUITOS_TENANT_ID: tenant,
};
const flag = 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED';
const invoiceId = '123e4567-e89b-42d3-a456-426614174001';
const path = '/api/billing/invoices/' + invoiceId + '/refunds';

test('invoice refund mutations are captured but remain disabled by default', () => {
  const result = resolveEnabledRouteConfig({ pathname: path, method: 'POST', env: baseEnv });
  assert.equal(result.group, 'billing-read');
  assert.equal(result.enabled, false);
  assert.equal(result.ready, false);
  assert.equal(result.pathSupported, true);
});

test('invoice refund route allows only POST when billing-read is explicitly enabled', () => {
  const env = { ...baseEnv, [flag]: 'true' };
  const allowed = resolveEnabledRouteConfig({ pathname: path, method: 'POST', env });
  assert.equal(allowed.group, 'billing-read');
  assert.equal(allowed.ready, true);
  assert.equal(allowed.methodAllowed, true);

  const wrongMethod = resolveEnabledRouteConfig({ pathname: path, method: 'GET', env });
  assert.equal(wrongMethod.group, 'billing-read');
  assert.equal(wrongMethod.pathSupported, true);
  assert.equal(wrongMethod.methodAllowed, false);
});

test('malformed invoice refund paths remain unsupported', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/invoices/not-a-uuid/refunds',
    method: 'POST',
    env: { ...baseEnv, [flag]: 'true' },
  });
  assert.equal(result.group, 'billing-read');
  assert.equal(result.pathSupported, false);
});
