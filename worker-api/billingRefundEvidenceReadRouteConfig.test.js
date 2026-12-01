import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const COMMON = {
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'test-service-role-key',
  RECRUITOS_TENANT_ID: '11111111-1111-4111-8111-111111111111',
};

test('refund evidence read is captured by billing-read and fails closed while its flag is disabled', () => {
  const pathname = '/api/billing/refund-reconciliation';
  const disabled = resolveEnabledRouteConfig({ pathname, method: 'GET', env: COMMON });
  assert.equal(disabled.group, 'billing-read');
  assert.equal(disabled.pathSupported, true);
  assert.equal(disabled.methodAllowed, true);
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.ready, false);

  const enabled = resolveEnabledRouteConfig({
    pathname,
    method: 'GET',
    env: { ...COMMON, RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' },
  });
  assert.equal(enabled.group, 'billing-read');
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.ready, true);
  assert.equal(enabled.methodAllowed, true);
});

test('refund evidence route allows GET only and does not match sibling paths', () => {
  const env = { ...COMMON, RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' };
  const post = resolveEnabledRouteConfig({ pathname: '/api/billing/refund-reconciliation', method: 'POST', env });
  assert.equal(post.group, 'billing-read');
  assert.equal(post.methodAllowed, false);
  assert.deepEqual(post.allowedMethods, ['GET']);
  assert.equal(resolveEnabledRouteConfig({ pathname: '/api/billing/refund-reconciliation-extra', method: 'GET', env }), null);
});
