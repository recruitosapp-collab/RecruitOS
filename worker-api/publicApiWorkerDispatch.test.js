import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const credentialTenantId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const productionHost = 'recruitos.recruitos-app.workers.dev';
const previewHost = 'pr-123.recruitos.recruitos-app.workers.dev';
const bearer = 'Bearer ros_live_' + keyId + '_' + 'a'.repeat(43);

const baseEnv = {
  RECRUITOS_TENANT_ID: tenantId,
  RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
  SUPABASE_URL: 'https://recruitos-test.supabase.co',
  SUPABASE_SECRET_KEY: 'synthetic-service-role-key',
  ASSETS: { fetch: () => Response.error() },
};

test('disabled public API routes return 501 without reaching the Render fallback', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ legacy: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/v1/requirements'), baseEnv);
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED');
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled public API routes fail closed when required webhook encryption binding is absent', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/integrations/webhooks', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  }), {
    ...baseEnv,
    RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true',
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
});

test('public v1 API authenticates against Supabase and scopes workspace reads to the credential tenant', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/rpc/recruitos_authenticate_public_api_credential') {
      return Response.json({ tenant_id: credentialTenantId, key_id: keyId, scopes: ['requirements:read'], role_id: 'owner', rate_limit_per_minute: 60, environment: 'production' });
    }
    if (target.pathname === '/rest/v1/rpc/recruitos_consume_public_api_rate_limit') {
      const payload = JSON.parse(init.body);
      assert.equal(payload.p_tenant_id, credentialTenantId);
      return Response.json({ allowed: true, remaining: 59, reset_at: '2026-11-28T04:00:00.000Z' });
    }
    if (target.pathname === '/rest/v1/workspace_stores') {
      const store = target.searchParams.get('store_key');
      if (store === 'eq.roles') return Response.json([{ payload: [{ id: 'owner', active: true, modules: ['Requirements'] }] }]);
      if (store === 'eq.workspace') return Response.json([{ payload: { requirements: [{ id: 'req-1', title: 'SDR', status: 'Open' }] } }]);
      if (store === 'eq.settings') return Response.json([{ payload: {} }]);
    }
    throw new Error('Unexpected Supabase request.');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/v1/requirements', {
      headers: { Authorization: bearer },
    }), {
      ...baseEnv,
      RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true',
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data[0].id, 'req-1');
    assert.equal(calls.length, 5);
    const workspaceCalls = calls.filter((call) => call.target.pathname === '/rest/v1/workspace_stores');
    assert.equal(workspaceCalls.length, 3);
    assert.ok(workspaceCalls.every((call) => call.target.searchParams.get('tenant_id') === 'eq.' + credentialTenantId));
    assert.ok(calls.every((call) => call.init.headers.Authorization === 'Bearer synthetic-service-role-key'));
  } finally { globalThis.fetch = originalFetch; }
});

test('public API rejects a browser tenant selector even when general tenant selection is enabled', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/v1/requirements', {
    headers: { Authorization: bearer, 'X-RecruitOS-Tenant-Id': 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
  }), {
    ...baseEnv,
    RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
    RECRUITOS_PREVIEW_TENANT_ID: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'PUBLIC_API_TENANT_SELECTOR_NOT_ALLOWED');
});

test('preview public API accepts only a credential for its isolated preview tenant', async () => {
  const originalFetch = globalThis.fetch;
  const previewTenantId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const previewProjectRef = 'aaaaaaaaaaaaaaaaaaaa';
  const productionProjectRef = 'bbbbbbbbbbbbbbbbbbbb';
  const productionTenantId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const previewOrigin = 'https://' + previewProjectRef + '.supabase.co';
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    assert.equal(target.origin, previewOrigin);
    assert.equal(init.headers.Authorization, 'Bearer preview-service-role-key');
    if (target.pathname === '/rest/v1/rpc/recruitos_authenticate_public_api_credential') {
      return Response.json({ tenant_id: tenantId, key_id: keyId, scopes: ['requirements:read'], role_id: 'owner', rate_limit_per_minute: 60, environment: 'preview' });
    }
    throw new Error('Preview tenant mismatch must stop before any further query.');
  };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/v1/requirements', {
      headers: { Authorization: 'Bearer ros_test_' + keyId + '_' + 'a'.repeat(43) },
    }), {
      RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_PREVIEW_SUPABASE_URL: previewOrigin,
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://' + productionProjectRef + '.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: JSON.stringify({
        previewProjectRef,
        previewTenantId,
        productionProjectRef,
        productionTenantId,
        version: 1,
      }),
      ASSETS: baseEnv.ASSETS,
      RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true',
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'TENANT_ENVIRONMENT_MISMATCH');
  } finally { globalThis.fetch = originalFetch; }
});

 
test('canonical Worker does not register an unapproved scheduled dispatcher', () => {
  assert.equal(worker.scheduled, undefined);
});


test('Preview Worker rejects a production webhook encryption binding before repository access', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('Preview must not reach a production binding.'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/v1/requirements'), {
      RECRUITOS_PREVIEW_TENANT_ID: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_WEBHOOK_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      ASSETS: baseEnv.ASSETS,
      RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED: 'true',
    });
    assert.equal(response.status, 503);
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});
