import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTenantId, resolveRequestTenant } from './requestTenant.js';

const tenantA = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const tenantB = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';

function request(path = '/api/workspace', selector = null) {
  const headers = selector === null ? {} : { 'x-recruitos-tenant-id': selector };
  return new Request('https://recruitos.example' + path, { headers });
}

test('normalizes UUID tenant identifiers before they become repository context', () => {
  assert.equal(normalizeTenantId('  ' + tenantB.toUpperCase() + '  '), tenantB);
  assert.equal(normalizeTenantId('not-a-uuid'), '');
});

test('uses the configured production tenant when no request selector is supplied', () => {
  assert.deepEqual(resolveRequestTenant({
    request: request(),
    env: {},
    productionTenantId: tenantA.toUpperCase(),
  }), { ok: true, tenantId: tenantA, source: 'environment-default' });
});

test('uses a validated request tenant when selector rollout is explicitly enabled', () => {
  assert.deepEqual(resolveRequestTenant({
    request: request('/api/workspace', tenantB.toUpperCase()),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: tenantA,
  }), { ok: true, tenantId: tenantB, source: 'request-header' });
});

test('rejects an explicit selector while the rollout flag is disabled', () => {
  const result = resolveRequestTenant({
    request: request('/api/workspace', tenantB),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'false' },
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'TENANT_SELECTION_DISABLED');
  assert.equal(result.tenantId, undefined);
});

test('rejects malformed selectors instead of falling back to the configured tenant', () => {
  const result = resolveRequestTenant({
    request: request('/api/workspace', 'tenant-b'),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, 'INVALID_TENANT_SELECTOR');
  assert.equal(result.tenantId, undefined);
});

test('Preview always remains pinned to its isolated tenant and rejects header overrides', () => {
  const result = resolveRequestTenant({
    request: request('/api/workspace', tenantA),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    isPreview: true,
    previewTenantId: tenantB,
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');

  assert.deepEqual(resolveRequestTenant({
    request: request(),
    isPreview: true,
    previewTenantId: tenantB,
    productionTenantId: tenantA,
  }), { ok: true, tenantId: tenantB, source: 'preview-binding' });
});

test('Platform Admin cannot change the tenant used to authenticate the administrator', () => {
  const result = resolveRequestTenant({
    request: request('/api/platform-admin/workspaces', tenantB),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, 'TENANT_SELECTOR_NOT_ALLOWED');
});

test('Cashfree webhooks cannot select a tenant from an untrusted request header', () => {
  const result = resolveRequestTenant({
    request: request('/api/billing/cashfree/webhook', tenantB),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, 'TENANT_SELECTOR_NOT_ALLOWED');
});

test('an invalid configured default fails closed as an empty tenant context', () => {
  assert.deepEqual(resolveRequestTenant({
    request: request(),
    productionTenantId: 'invalid',
  }), { ok: true, tenantId: '', source: 'environment-default' });
});

test('one-time owner setup cannot select another tenant with the shared setup credential', () => {
  const result = resolveRequestTenant({
    request: new Request('https://recruitos.example/api/auth/setup', {
      method: 'POST',
      headers: { 'x-recruitos-tenant-id': tenantB },
    }),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, 'TENANT_SELECTOR_NOT_ALLOWED');
});


test('rejects request tenant selectors for public platform readiness', () => {
  const result = resolveRequestTenant({
    request: request('/api/platform-readiness', tenantB),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, 'TENANT_SELECTOR_NOT_ALLOWED');
});


test('production cannot select the isolated Preview tenant even when tenant selection is enabled', () => {
  const result = resolveRequestTenant({
    request: request('/api/workspace', tenantB),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    previewTenantId: tenantB,
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');
});

test('production fails closed when its default tenant collides with the configured Preview tenant', () => {
  const result = resolveRequestTenant({
    request: request(),
    previewTenantId: tenantA,
    productionTenantId: tenantA,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
  assert.equal(result.code, 'PREVIEW_TENANT_CONFIGURATION_COLLISION');
});
