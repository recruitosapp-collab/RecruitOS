import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTenantId, resolveRequestTenant } from './requestTenant.js';

const productionTenant = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const previewTenant = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
const selectedTenant = '2d5b2e81-4a9c-4d75-8c21-0a6e9d2f7b44';

function makeRequest(path = '/api/workspace', selector = null, method = 'GET') {
  const headers = selector === null ? {} : { 'x-recruitos-tenant-id': selector };
  return new Request('https://recruitos.example' + path, { method, headers });
}

test('normalizes valid UUID tenant identifiers and rejects invalid values', () => {
  assert.equal(normalizeTenantId('  ' + previewTenant.toUpperCase() + '  '), previewTenant);
  assert.equal(normalizeTenantId('not-a-uuid'), '');
});

test('uses the configured production tenant when no selector is supplied', () => {
  assert.deepEqual(resolveRequestTenant({
    request: makeRequest(),
    productionTenantId: productionTenant.toUpperCase(),
  }), { ok: true, tenantId: productionTenant, source: 'environment-default' });
});

test('uses the dedicated Preview tenant when the request host is a Preview deployment', () => {
  assert.deepEqual(resolveRequestTenant({
    request: makeRequest(),
    isPreview: true,
    previewTenantId: previewTenant,
    productionTenantId: productionTenant,
  }), { ok: true, tenantId: previewTenant, source: 'preview-binding' });
});

test('fails closed when the production tenant binding is missing or invalid', () => {
  for (const value of ['', 'not-a-uuid']) {
    const result = resolveRequestTenant({ request: makeRequest(), productionTenantId: value });
    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    assert.equal(result.code, 'PRODUCTION_TENANT_BINDING_MISSING');
  }
});

test('fails closed when the isolated Preview tenant binding is missing or invalid', () => {
  for (const value of ['', 'not-a-uuid']) {
    const result = resolveRequestTenant({ request: makeRequest(), isPreview: true, previewTenantId: value });
    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    assert.equal(result.code, 'PREVIEW_TENANT_BINDING_MISSING');
  }
});

test('rejects production and Preview tenant binding collisions in both environments', () => {
  for (const isPreview of [false, true]) {
    const result = resolveRequestTenant({
      request: makeRequest(),
      isPreview,
      previewTenantId: productionTenant,
      productionTenantId: productionTenant,
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    assert.equal(result.code, 'TENANT_BINDING_COLLISION');
  }
});

test('allows an explicitly enabled production tenant selector as an untrusted hint', () => {
  assert.deepEqual(resolveRequestTenant({
    request: makeRequest('/api/workspace', selectedTenant),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: productionTenant,
    previewTenantId: previewTenant,
  }), { ok: true, tenantId: selectedTenant, source: 'request-header' });
});

test('rejects explicit selectors while tenant selection is disabled', () => {
  const result = resolveRequestTenant({
    request: makeRequest('/api/workspace', selectedTenant),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'false' },
    productionTenantId: productionTenant,
    previewTenantId: previewTenant,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'TENANT_SELECTION_DISABLED');
});

test('rejects malformed tenant selectors rather than falling back to production', () => {
  const result = resolveRequestTenant({
    request: makeRequest('/api/workspace', 'tenant-b'),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: productionTenant,
    previewTenantId: previewTenant,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, 'INVALID_TENANT_SELECTOR');
});

test('production cannot select the isolated Preview tenant', () => {
  const result = resolveRequestTenant({
    request: makeRequest('/api/workspace', previewTenant),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: productionTenant,
    previewTenantId: previewTenant,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');
});

test('Preview requests cannot override their dedicated tenant with a request header', () => {
  const result = resolveRequestTenant({
    request: makeRequest('/api/workspace', productionTenant),
    isPreview: true,
    previewTenantId: previewTenant,
    productionTenantId: productionTenant,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 403);
  assert.equal(result.code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');
});

test('public API tenant identity cannot be selected with the internal tenant header', () => {
  const result = resolveRequestTenant({
    request: makeRequest('/api/v1/candidates', previewTenant),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: productionTenant,
    previewTenantId: previewTenant,
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(result.code, 'PUBLIC_API_TENANT_SELECTOR_NOT_ALLOWED');
});

test('owner setup and unauthenticated setup status cannot select a tenant', () => {
  for (const path of ['/api/auth/setup', '/api/auth/setup-status']) {
    const result = resolveRequestTenant({
      request: makeRequest(path, previewTenant, path.endsWith('/setup') ? 'POST' : 'GET'),
      env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
      productionTenantId: productionTenant,
      previewTenantId: previewTenant,
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.equal(result.code, 'TENANT_SELECTOR_NOT_ALLOWED');
  }
});

test('Platform Admin, readiness and Cashfree webhooks cannot select tenant context', () => {
  for (const path of ['/api/platform-readiness', '/api/platform-admin/workspaces', '/api/billing/cashfree/webhook']) {
    const result = resolveRequestTenant({
      request: makeRequest(path, previewTenant),
      env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
      productionTenantId: productionTenant,
      previewTenantId: previewTenant,
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 400);
    assert.equal(result.code, 'TENANT_SELECTOR_NOT_ALLOWED');
  }
});

test('Preview tenant-backed APIs require a valid production tenant reference when the release guard is enabled', () => {
  for (const productionTenantId of ['', 'not-a-uuid']) {
    const result = resolveRequestTenant({
      request: makeRequest(),
      env: { RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE: 'true' },
      isPreview: true,
      previewTenantId: previewTenant,
      productionTenantId,
    });
    assert.equal(result.ok, false);
    assert.equal(result.status, 503);
    assert.equal(result.code, 'PRODUCTION_TENANT_BINDING_MISSING');
  }

  const ready = resolveRequestTenant({
    request: makeRequest(),
    env: { RECRUITOS_PREVIEW_REQUIRE_PRODUCTION_TENANT_REFERENCE: 'true' },
    isPreview: true,
    previewTenantId: previewTenant,
    productionTenantId: productionTenant,
  });
  assert.deepEqual(ready, { ok: true, tenantId: previewTenant, source: 'preview-binding' });
});

test('tenant selection requires a valid Preview binding before it can be enabled', () => {
  const result = resolveRequestTenant({
    request: makeRequest('/api/workspace', selectedTenant),
    env: { RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true' },
    productionTenantId: productionTenant,
    previewTenantId: '',
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
  assert.equal(result.code, 'PREVIEW_TENANT_BINDING_MISSING');
});
