import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const productionHost = 'recruitos.recruitos-app.workers.dev';
const previewHost = 'pr-123.recruitos-app.workers.dev';

test('disabled Data Migration paths never fall through to the legacy API proxy', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/integrations/data-migration/jobs'), {
      RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'false',
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'DATA_MIGRATION_ROUTES_DISABLED');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled Data Migration routes fail closed when encryption and signing keys are absent', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Data Migration must not proxy to legacy API'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/integrations/data-migration/jobs'), {
      RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.routeGroup, 'data-migration');
    assert.ok(body.missingBindings.includes('RECRUITOS_DOCUMENT_ENCRYPTION_KEY'));
    assert.ok(body.missingBindings.includes('RECRUITOS_BACKUP_SIGNING_KEY'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview Data Migration rejects a production backup-signing key collision', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Preview collision must fail before storage access'); };
  try {
    const sharedKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/integrations/data-migration/jobs'), {
      RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(8))),
      RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY: sharedKey,
      RECRUITOS_BACKUP_SIGNING_KEY: sharedKey,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_BACKUP_SIGNING_KEY_COLLISION');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Worker has no scheduled retention handler until a maintenance release is approved', () => {
  assert.equal(worker.scheduled, undefined);
});

test('Preview Data Migration jobs use only the isolated Preview Supabase project and tenant', async () => {
  const originalFetch = globalThis.fetch;
  const previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const ownerId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const token = 'preview-session-token-12345678901234567890';
  const previewOrigin = 'https://recruitos-preview-test.supabase.co';
  const previewServiceKey = 'preview-only-service-role-key';
  const encryptionKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(8)));
  const signingKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
  const calls = [];

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const headers = new Headers(init.headers || (input instanceof Request ? input.headers : undefined));
    const method = String(init.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    calls.push({ url, headers, method, body: init.body });
    assert.equal(url.origin, previewOrigin, 'Preview must never contact the production Supabase project');
    assert.equal(headers.get('authorization'), 'Bearer ' + previewServiceKey);
    assert.equal(headers.get('apikey'), previewServiceKey);

    if (url.pathname === '/rest/v1/workspace_stores') {
      assert.equal(url.searchParams.get('tenant_id'), 'eq.' + previewTenantId);
      assert.equal(url.searchParams.get('store_key'), 'eq.users');
      return Response.json([{
        payload: [{ id: ownerId, name: 'Preview Owner', active: true, isOwner: true }],
      }]);
    }
    if (url.pathname === '/rest/v1/recruitos_sessions') {
      assert.equal(url.searchParams.get('tenant_id'), 'eq.' + previewTenantId);
      return Response.json([{ user_id: ownerId, expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (url.pathname === '/rest/v1/workspace_memberships') {
      assert.equal(url.searchParams.get('tenant_id'), 'eq.' + previewTenantId);
      assert.equal(url.searchParams.get('user_id'), 'eq.' + ownerId);
      assert.equal(url.searchParams.get('status'), 'eq.active');
      return Response.json([{ tenant_id: previewTenantId, user_id: ownerId, status: 'active' }]);
    }
    if (url.pathname === '/rest/v1/rpc/recruitos_list_data_migration_jobs') {
      assert.equal(method, 'POST');
      assert.equal(JSON.parse(init.body).p_tenant_id, previewTenantId);
      return Response.json([]);
    }
    throw new Error('Unexpected Preview Data Migration storage request: ' + url.pathname);
  };

  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/integrations/data-migration/jobs?limit=10', {
      headers: {
        Cookie: 'recruitos_session=' + token,
        Origin: 'https://' + previewHost,
      },
    }), {
      RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: previewOrigin,
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: previewServiceKey,
      RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
      RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: encryptionKey,
      RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY: signingKey,
      ASSETS: { fetch: () => Response.error() },
    });

    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).jobs, []);
    assert.ok(calls.length >= 4);
    assert.ok(calls.every((call) => call.url.origin === previewOrigin));
    assert.ok(calls.every((call) => call.headers.get('authorization') === 'Bearer ' + previewServiceKey));
    assert.ok(calls.some((call) => call.url.pathname === '/rest/v1/workspace_memberships'));
    assert.ok(calls.some((call) => call.url.pathname === '/rest/v1/rpc/recruitos_list_data_migration_jobs'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Preview Data Migration rejects a production/Preview tenant binding collision before storage access', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('Tenant collision must fail before Supabase access');
  };
  const previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/integrations/data-migration/jobs'), {
      RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview-test.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
      RECRUITOS_TENANT_ID: previewTenantId,
      RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(8))),
      RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(9))),
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'TENANT_BINDING_COLLISION');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('Production Data Migration cannot select the isolated Preview tenant', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('Production must reject Preview tenant selection before storage access');
  };
  const productionTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/integrations/data-migration/jobs', {
      headers: { 'x-recruitos-tenant-id': previewTenantId },
    }), {
      RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED: 'true',
      RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-production-test.supabase.co',
      SUPABASE_SECRET_KEY: 'production-test-service-role-key',
      RECRUITOS_TENANT_ID: productionTenantId,
      RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(1))),
      RECRUITOS_BACKUP_SIGNING_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(2))),
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('disabled Gemini generation is reserved and never falls through to the legacy API proxy', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('AI generation must not proxy to legacy API'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate'), {
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'false',
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'WORKER_AI_BILLING_ROUTE_DISABLED');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled Gemini generation fails closed before storage or provider calls when its secret is absent', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Missing Gemini secret must fail before network calls'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate'), {
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.routeGroup, 'ai-generation');
    assert.ok(body.missingBindings.includes('GEMINI_API_KEY'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview rejects a Gemini secret reused from Production', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Preview secret collision must fail before storage access'); };
  try {
    const sharedKey = 'same-gemini-secret-for-negative-test';
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/ai/generate'), {
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_GEMINI_API_KEY: sharedKey,
      GEMINI_API_KEY: sharedKey,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_GEMINI_KEY_COLLISION');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('unimplemented billing lifecycle routes remain reserved and cannot reach Render', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('Billing must remain reserved until its lifecycle is integrated'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription'), {
      RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED: 'false',
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'WORKER_AI_BILLING_ROUTE_DISABLED');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});
