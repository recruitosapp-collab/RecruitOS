import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.js'

const productionHost = 'recruitos.recruitos-app.workers.dev'
const previewHost = 'pr-123.recruitos.recruitos-app.workers.dev'

function isolatedPreviewBindings(previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43') {
  const previewProjectRef = 'aaaaaaaaaaaaaaaaaaaa';
  const productionProjectRef = 'bbbbbbbbbbbbbbbbbbbb';
  const productionTenantId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  return {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://' + previewProjectRef + '.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
    RECRUITOS_TENANT_ID: productionTenantId,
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
  };
}


test('Preview health endpoints fail closed when production credentials are present', async () => {
  const originalFetch = globalThis.fetch
  let upstreamCalled = false
  let assetsCalled = false
  globalThis.fetch = async () => { upstreamCalled = true; throw new Error('Preview health must fail before upstream access') }
  try {
    for (const pathname of ['/api/health', '/api/edge-health']) {
      const response = await worker.fetch(new Request('https://' + previewHost + pathname), {
        SUPABASE_URL: 'https://production.supabase.co',
        SUPABASE_SECRET_KEY: 'production-only-key',
        RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
        ASSETS: { fetch: async () => { assetsCalled = true; return new Response('asset') } },
      })
      assert.equal(response.status, 503, pathname)
      assert.equal((await response.json()).code, 'PREVIEW_PRODUCTION_BINDINGS_PRESENT', pathname)
    }
    assert.equal(upstreamCalled, false)
    assert.equal(assetsCalled, false)
  } finally { globalThis.fetch = originalFetch }
})

test('Preview rejects a production API origin before health, upstream, or asset handling', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Preview must not reach production API'); };
  const scenarios = [
    {
      previewOrigin: 'https://recruitos-api.onrender.com',
      allowedHost: 'recruitos-api.onrender.com',
      productionOrigin: undefined,
    },
    {
      previewOrigin: 'https://prod-api.example.test',
      allowedHost: 'prod-api.example.test',
      productionOrigin: 'https://prod-api.example.test',
    },
    {
      // A custom Production origin must not hide the canonical Production fallback.
      previewOrigin: 'https://recruitos-api.onrender.com',
      allowedHost: 'recruitos-api.onrender.com',
      productionOrigin: 'https://custom-production-api.example.test',
    },
  ];
  try {
    for (const scenario of scenarios) {
      const env = {
        RECRUITOS_PREVIEW_API_ORIGIN: scenario.previewOrigin,
        RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: scenario.allowedHost,
        RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
        ASSETS: { fetch: async () => { assetCalls += 1; return new Response('asset'); } },
      };
      if (scenario.productionOrigin) env.RECRUITOS_API_ORIGIN = scenario.productionOrigin;
      const response = await worker.fetch(new Request('https://' + previewHost + '/api/health'), env);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).code, 'PREVIEW_API_ORIGIN_COLLISION');
    }
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview tenant collisions fail before health, edge-health, and legacy API routing', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Preview tenant collision must fail before upstream'); };
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  try {
    for (const pathname of ['/api/health', '/api/edge-health', '/api/not-yet-native']) {
      const response = await worker.fetch(new Request('https://' + previewHost + pathname), {
        RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
        RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
        RECRUITOS_PREVIEW_TENANT_ID: tenantId,
        RECRUITOS_TENANT_ID: tenantId.toUpperCase(),
        ASSETS: { fetch: async () => { assetCalls += 1; return new Response('asset'); } },
      });
      assert.equal(response.status, 503, pathname);
      assert.equal((await response.json()).code, 'TENANT_BINDING_COLLISION', pathname);
    }
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test('proxies API requests to configured preview API and preserves method, headers, body, and JSON response', async () => {
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (request) => { captured = request; return Response.json({ setupRequired: false }) }
  try {
    const request = new Request('https://' + previewHost + '/api/auth/setup-status?check=1', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Test': 'proxy' }, body: JSON.stringify({ value: 1 }) })
    const response = await worker.fetch(request, {
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
      RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
      RECRUITOS_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_ISOLATION_IDENTITY_BINDING: JSON.stringify({
        previewProjectRef: 'aaaaaaaaaaaaaaaaaaaa',
        previewTenantId: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
        productionProjectRef: 'bbbbbbbbbbbbbbbbbbbb',
        productionTenantId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        version: 1,
      }),
      ASSETS: { fetch: () => Response.error() },
    })
    assert.equal(captured.url, 'https://preview-api.example.test/api/auth/setup-status?check=1')
    assert.equal(captured.method, 'POST')
    assert.equal(captured.headers.get('x-test'), 'proxy')
    assert.equal(captured.headers.get('x-tenant-id'), '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43')
    assert.equal(await captured.text(), JSON.stringify({ value: 1 }))
    assert.deepEqual(await response.json(), { setupRequired: false })
    assert.equal(response.status, 200)
  } finally { globalThis.fetch = originalFetch }
})

test('Preview legacy API proxy requires and injects its dedicated tenant binding', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const missingTenant = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native'), {
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
      RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
    });
    assert.equal(missingTenant.status, 503);
    assert.equal((await missingTenant.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.equal(upstreamCalls, 0);

    const wrongTenant = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native', {
      headers: { 'x-tenant-id': '9d2aa51c-c29c-4602-8d2c-60a19c482218' },
    }), {
      ...isolatedPreviewBindings(),
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
      RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
    });
    assert.equal(wrongTenant.status, 403);
    assert.deepEqual(await wrongTenant.json(), { error: 'Tenant context cannot be changed by the client.' });
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('does not silently serve HTML for a successful upstream API response', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response('<!doctype html><html>SPA fallback</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/setup-status'), { ASSETS: { fetch: () => Response.error() } })
    assert.equal(response.status, 502)
    assert.match(response.headers.get('content-type'), /application\/json/)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const body = await response.json()
    assert.match(body.error, /non-JSON response/)
    assert.match(body.error, /HTTP 200/)
  } finally { globalThis.fetch = originalFetch }
})

test('preserves upstream rate-limit status and Retry-After', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => Response.json({ error: 'slow down' }, { status: 429, headers: { 'Retry-After': '45' } })
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/setup-status'), { ASSETS: { fetch: () => Response.error() } })
    assert.equal(response.status, 429)
    assert.equal(response.headers.get('retry-after'), '45')
    assert.deepEqual(await response.json(), { error: 'slow down' })
  } finally { globalThis.fetch = originalFetch }
})

test('returns a no-store JSON gateway error when the API connection fails', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('upstream connection refused') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/legacy-gateway-error'), { ASSETS: { fetch: () => Response.error() } })
    assert.equal(response.status, 502)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), { error: 'RecruitOS API is temporarily unavailable.' })
  } finally { globalThis.fetch = originalFetch }
})

test('serves non-API assets through the Cloudflare assets binding', async () => {
  const request = new Request('https://' + productionHost + '/')
  const expected = new Response('frontend asset', { status: 200 })
  const response = await worker.fetch(request, { ASSETS: { fetch: async (actual) => { assert.equal(actual.url, request.url); return expected } } })
  assert.equal(response, expected)
})

test('blocks preview API access when no isolated preview API origin is configured', async () => {
  const originalFetch = globalThis.fetch
  let called = false
  globalThis.fetch = async () => { called = true; return Response.json({ ok: true }) }
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), { ASSETS: { fetch: () => Response.error() } })
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const body = await response.json()
    assert.equal(body.code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN')
    assert.ok(body.reasons.includes('PREVIEW_PRODUCTION_SUPABASE_REFERENCE_INVALID'))
    assert.equal(called, false)
  } finally { globalThis.fetch = originalFetch }
});

test('uses an explicitly configured production API origin instead of the legacy fallback', async () => {
  const originalFetch = globalThis.fetch
  let target
  globalThis.fetch = async (request) => { target = new URL(request.url).origin; return Response.json({ ok: true }) }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/legacy-origin-test'), {
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      ASSETS: { fetch: () => Response.error() },
    })
    assert.equal(response.status, 200)
    assert.equal(target, 'https://api.recruitos.example')
  } finally { globalThis.fetch = originalFetch }
})

test('rejects malformed or non-origin API configuration without making an upstream request', async () => {
  const originalFetch = globalThis.fetch
  let called = false
  globalThis.fetch = async () => { called = true; return Response.json({ ok: true }) }
  try {
    for (const origin of ['javascript:alert(1)', 'http://api.example.test', 'http://localhost:8787', 'https://user:pass@api.example.test', 'https://api.example.test/base']) {
      const response = await worker.fetch(new Request('https://' + productionHost + '/api/legacy-origin-test'), {
        RECRUITOS_API_ORIGIN: origin,
        ASSETS: { fetch: () => Response.error() },
      })
      assert.equal(response.status, 503)
      assert.equal(response.headers.get('cache-control'), 'no-store')
      assert.deepEqual(await response.json(), { error: 'RecruitOS API origin is misconfigured.' })
    }
    assert.equal(called, false)
  } finally { globalThis.fetch = originalFetch }
})


test('reports Cloudflare edge health without contacting the legacy API', async () => {
  const originalFetch = globalThis.fetch
  let upstreamCalled = false
  globalThis.fetch = async () => { upstreamCalled = true; throw new Error('must not proxy edge health') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/edge-health'), {})
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.deepEqual(await response.json(), {
      service: 'recruitos-edge-api',
      runtime: 'cloudflare-workers',
      status: 'ok',
    })
    assert.equal(upstreamCalled, false)
  } finally { globalThis.fetch = originalFetch }
})

test('restricts the Cloudflare edge health endpoint to GET', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/edge-health', { method: 'POST' }), {})
  assert.equal(response.status, 405)
  assert.equal(response.headers.get('allow'), 'GET')
  assert.deepEqual(await response.json(), { error: 'Method not allowed.' })
})


test('serves auth setup status from tenant-scoped Supabase storage when Worker secrets are configured', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    const target = new URL(url)
    calls.push({ target, init })
    if (target.pathname === '/rest/v1/workspace_stores') return Response.json([{ payload: [] }])
    throw new Error('unexpected Supabase route')
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/setup-status'), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { setupRequired: true })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].target.searchParams.get('tenant_id'), 'eq.9d2aa51c-c29c-4602-8d2c-60a19c482218')
    assert.equal(calls[0].target.searchParams.get('store_key'), 'eq.users')
    assert.equal(calls[0].init.headers.Authorization, 'Bearer server-only-test-key')
  } finally { globalThis.fetch = originalFetch }
})

test('serves the authenticated session from Worker-native Supabase session and user stores', async () => {
  const originalFetch = globalThis.fetch
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566'
  const calls = []
  globalThis.fetch = async (url, init) => {
    const target = new URL(url)
    calls.push({ target, init })
    if (target.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }])
    }
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key')
      if (key === 'eq.users') return Response.json([{ payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }])
      if (key === 'eq.roles') return Response.json([{ payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }])
    }
    throw new Error('unexpected Supabase route')
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43) },
    }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      ASSETS: { fetch: () => Response.error() },
    })
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.user.id, userId)
    assert.equal(body.user.role, 'Agency Owner')
    assert.deepEqual(body.user.permissions, { modules: ['Dashboard'], canEdit: true, canManageTeam: true })
    assert.equal(calls.length, 3)
    assert.ok(calls.every((call) => call.init.headers.Authorization === 'Bearer server-only-test-key'))
    assert.ok(calls.every((call) => call.target.searchParams.get('tenant_id') === 'eq.' + tenantId))
  } finally { globalThis.fetch = originalFetch }
})


test('keeps auth routes on the legacy API until the explicit Worker auth rollout flag is enabled', async () => {
  const originalFetch = globalThis.fetch
  let upstreamTarget
  globalThis.fetch = async (request) => {
    upstreamTarget = new URL(request.url).origin
    return Response.json({ user: { id: 'legacy-session-user' } })
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43) },
    }), {
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    })
    assert.equal(response.status, 200)
    assert.equal(upstreamTarget, 'https://recruitos-api.onrender.com')
    assert.deepEqual(await response.json(), { user: { id: 'legacy-session-user' } })
  } finally { globalThis.fetch = originalFetch }
})

test('routes first-owner setup and its audit event through one atomic Supabase RPC before creating a Worker session', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const calls = [];
  let createdUserId = null;
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'GET') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ payload: [] }]);
      if (key === 'eq.roles') return Response.json([{ payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }]);
    }
    if (target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner_with_audit') {
      const body = JSON.parse(init.body);
      createdUserId = body.p_user.id;
      if (body.p_audit_event.actorId !== createdUserId || body.p_audit_event.entityType !== 'WorkspaceOwner') throw new Error('owner audit event is not bound to the owner');
      return Response.json({ created: true, users: [body.p_user] });
    }
    if (target.pathname === '/rest/v1/workspace_memberships' && init.method === 'GET') {
      return Response.json([{ tenant_id: tenantId, user_id: createdUserId, status: 'active' }]);
    }
    if (target.pathname === '/rest/v1/recruitos_sessions' && init.method === 'POST') return new Response(null, { status: 201 });
    throw new Error('unexpected Supabase route');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ setupToken: 'setup-secret', name: 'Owner', email: 'owner@example.test', password: 'long-password-123' }),
    }), {
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_SETUP_TOKEN: 'setup-secret',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).user.email, 'owner@example.test');
    const rpc = calls.find((call) => call.target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner_with_audit');
    assert.ok(rpc);
    assert.equal(JSON.parse(rpc.init.body).p_tenant_id, tenantId);
    assert.equal(JSON.parse(rpc.init.body).p_audit_event.actorId, createdUserId);
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/workspace_memberships' && call.init.method === 'GET'));
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/recruitos_sessions' && call.init.method === 'POST'));
    assert.equal(calls.some((call) => call.target.pathname === '/rest/v1/workspace_stores' && call.init.method === 'POST'), false);
    assert.equal(calls.some((call) => call.target.pathname === '/rest/v1/workspace_stores' && call.target.searchParams.get('store_key') === 'eq.audit-events'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('serves Worker-native documents only behind the document feature flag and a valid durable session', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }]);
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.roles') return Response.json([{ payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Candidates'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.documents') return Response.json([{ payload: [{ id: 'cv-1', title: 'CV', type: 'Candidate CV' }] }]);
    }
    throw new Error('unexpected Supabase route');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/documents', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43) },
    }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).documents.map((document) => document.id), ['cv-1']);
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/recruitos_sessions'));
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/workspace_stores' && call.target.searchParams.get('store_key') === 'eq.documents'));
  } finally { globalThis.fetch = originalFetch; }
});

test('serves Worker-native workspace API only behind its explicit feature flag', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  globalThis.fetch = async (url) => {
    const target = new URL(url);
    if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }]);
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ payload: [{ id: userId, name: 'Owner', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.roles') return Response.json([{ payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Candidates'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.workspace') return Response.json([{ payload: { clients: [{ id: 'client-1' }], candidates: [{ id: 'candidate-1' }] } }]);
      if (key === 'eq.settings') return Response.json([{ payload: {} }]);
    }
    throw new Error('unexpected Supabase route');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/workspace', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43) },
    }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.workspace.clients, []);
    assert.deepEqual(body.workspace.candidates, [{ id: 'candidate-1' }]);
  } finally { globalThis.fetch = originalFetch; }
});

test('keeps /api/health on Node fallback while the native health flag is disabled', async () => {
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (request) => { captured = request; return Response.json({ status: 'ok' }) }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/health'), {})
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: 'ok' })
    assert.equal(captured.method, 'GET')
    assert.equal(new URL(captured.url).pathname, '/api/health')
  } finally { globalThis.fetch = originalFetch }
})

test('native health mirrors Node Origin and configured x-tenant-id checks without storage or upstream calls', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('native health must not contact upstream'); };
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/health', {
      headers: {
        Origin: 'https://app.example.test',
        'x-tenant-id': tenantId,
        'x-recruitos-tenant-id': '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      },
    }), {
      RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
      RECRUITOS_TENANT_ID: tenantId,
      RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('native health rejects a disallowed Origin before tenant validation', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/health', {
    headers: { Origin: 'https://evil.example.test', 'x-tenant-id': 'wrong-tenant' },
  }), {
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Origin is not allowed.' });
});

test('native health rejects a client-selected tenant exactly like Node', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/health', {
    headers: { Origin: 'https://app.example.test', 'x-tenant-id': 'wrong-tenant' },
  }), {
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Tenant context cannot be changed by the client.' });
});

test('Preview native health uses only its dedicated tenant and allowed-origin bindings', async () => {
  const tenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const response = await worker.fetch(new Request('https://' + previewHost + '/api/health', {
    headers: { Origin: 'https://preview.example.test', 'x-tenant-id': tenantId },
  }), {
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_PREVIEW_TENANT_ID: tenantId,
    RECRUITOS_PREVIEW_ALLOWED_ORIGINS: 'https://preview.example.test',
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('native health validates Origin and tenant before unmatched methods or paths', async () => {
  const env = {
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
  };
  const disallowedOrigin = await worker.fetch(new Request('https://' + productionHost + '/api/health', {
    method: 'POST',
    headers: { Origin: 'https://evil.example.test', 'x-tenant-id': 'wrong' },
  }), env);
  assert.equal(disallowedOrigin.status, 403);
  assert.deepEqual(await disallowedOrigin.json(), { error: 'Origin is not allowed.' });

  const wrongTenant = await worker.fetch(new Request('https://' + productionHost + '/api/health', {
    method: 'POST',
    headers: { Origin: 'https://app.example.test', 'x-tenant-id': 'wrong' },
  }), env);
  assert.equal(wrongTenant.status, 403);
  assert.deepEqual(await wrongTenant.json(), { error: 'Tenant context cannot be changed by the client.' });

  const malformedPath = await worker.fetch(new Request('https://' + productionHost + '/api/health/', {
    headers: { Origin: 'https://evil.example.test' },
  }), env);
  assert.equal(malformedPath.status, 403);
  assert.deepEqual(await malformedPath.json(), { error: 'Origin is not allowed.' });
});


test('native health returns Node-compatible 404 for unsupported methods', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/health', { method: 'POST' }), {
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
  });
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), { error: 'Not found.' });
});


test('forwards non-GET /api/health methods to Node instead of inventing a Worker 405', async () => {
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (request) => {
    captured = request
    return Response.json({ error: 'Not found.' }, { status: 404 })
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/health', { method: 'POST' }), {})
    assert.equal(response.status, 404)
    assert.equal(captured.method, 'POST')
    assert.equal(new URL(captured.url).pathname, '/api/health')
  } finally { globalThis.fetch = originalFetch }
})

test('does not claim API health when fallback is disabled before a native health handler exists', async () => {
  const originalFetch = globalThis.fetch
  let upstreamCalled = false
  globalThis.fetch = async () => { upstreamCalled = true; throw new Error('disabled fallback must not call Node') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/health'), {
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
    })
    assert.equal(response.status, 501)
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED')
    assert.equal(upstreamCalled, false)
  } finally { globalThis.fetch = originalFetch }
})

test('blocks unhandled production API routes before the Render upstream when fallback is explicitly disabled', async () => {
  const originalFetch = globalThis.fetch
  let upstreamCalls = 0
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Render must not be called') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/not-yet-native'), {
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
    })
    assert.equal(response.status, 501)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED')
    assert.equal(upstreamCalls, 0)
  } finally { globalThis.fetch = originalFetch }
})

test('blocks unhandled preview API routes before the missing-preview-origin response', async () => {
  const originalFetch = globalThis.fetch
  let upstreamCalls = 0
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('preview upstream must not be called') }
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native'), {
      RECRUITOS_TENANT_ID: '11111111-1111-4111-8111-111111111111',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
    })
    assert.equal(response.status, 503)
    assert.equal((await response.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN')
    assert.equal(upstreamCalls, 0)
  } finally { globalThis.fetch = originalFetch }
});

test('reserves public API and integration paths from Render while the global rollback fallback remains available', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    throw new Error('Worker-only public API paths must never reach Render');
  };
  try {
    for (const pathname of [
      '/api/v1',
      '/api/v1/candidates',
      '/api/integrations/api-keys',
      '/api/integrations/webhooks/events',
      '/api/%76%31/candidates',
      '/api/%2576%2531/candidates',
      '/API/INTEGRATIONS/api-keys',
    ]) {
      const response = await worker.fetch(new Request('https://' + productionHost + pathname), {
        RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
        ASSETS: { fetch: () => Response.error() },
      });
      const canonicalPath = !pathname.includes('%') && !pathname.startsWith('/API/') && !pathname.includes('//');
      assert.equal(response.status, canonicalPath ? 501 : 404, pathname);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const body = await response.json();
      if (canonicalPath) assert.equal(body.code, 'WORKER_PUBLIC_API_NOT_ENABLED', pathname);
      else assert.equal(body.error, 'API path must use its canonical encoding.', pathname);
    }
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('enabled Worker route rejects unsupported methods before the legacy upstream', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/login', { method: 'GET' }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'POST');
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('enabled Worker route fails closed when required runtime bindings are missing', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/settings'), {
      RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('enabled Worker route returns 404 for an unregistered subpath before checking bindings', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/settings/unregistered'), {
      RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 404);
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('enabled Worker route returns 405 for an unsupported method before checking bindings', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/settings', { method: 'POST' }), {
      RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'GET, PUT');
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('enabled Worker route rejects noncanonical encoded paths without proxying', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/%61uth/login', { method: 'POST' }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 404);
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('blocks normalized API prefix variants before asset or upstream fallback when disabled', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Render must not be called'); };
  try {
    for (const pathname of [
      '/API/not-yet-native',
      '/%61pi/not-yet-native',
      '/api%2fnot-yet-native',
      '/api//not-yet-native',
    ]) {
      const response = await worker.fetch(new Request('https://' + productionHost + pathname), {
        RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
        RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
        ASSETS: { fetch: () => { assetCalls += 1; return Response.error(); } },
      });
      assert.equal(response.status, 404, pathname);
      assert.equal(response.headers.get('cache-control'), 'no-store', pathname);
      assert.equal((await response.json()).error, 'API path must use its canonical encoding.', pathname);
    }
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled Worker route rejects unregistered subpaths before the legacy upstream', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/workspace/unregistered'), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 404);
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('Preview native auth remains blocked until database and tenant isolation are proven', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('Preview auth must not read a shared or unverified database');
  };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), {
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-service-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.ok(body.reasons.includes('PREVIEW_ISOLATION_IDENTITY_BINDING_MISSING'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview tenant-backed GET and write routes fail closed while edge health remains database-free', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error('Preview tenant-backed API must not contact Supabase or Node before isolation');
  };
  const env = {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-service-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
    ASSETS: { fetch: () => Response.error() },
  };
  try {
    for (const [pathname, method] of [
      ['/api/auth/session', 'GET'],
      ['/api/workspace', 'GET'],
      ['/api/workspace', 'PUT'],
      ['/api/documents', 'GET'],
    ]) {
      const response = await worker.fetch(new Request('https://' + previewHost + pathname, { method }), env);
      assert.equal(response.status, 503, pathname + ' ' + method);
      assert.equal((await response.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN', pathname + ' ' + method);
    }
    const health = await worker.fetch(new Request('https://' + previewHost + '/api/edge-health'), env);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).runtime, 'cloudflare-workers');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview tenant-backed API gate blocks POST, PATCH, DELETE and HEAD before route handlers or fallback', async () => {
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = async () => {
    networkCalls += 1;
    throw new Error('Unisolated Preview API methods must not reach an upstream.');
  };
  const env = {
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-service-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
    ASSETS: { fetch: () => Response.error() },
  };
  try {
    for (const [pathname, method] of [
      ['/api/auth/login', 'POST'],
      ['/api/workspace', 'PATCH'],
      ['/api/documents/example', 'DELETE'],
      ['/api/auth/session', 'HEAD'],
    ]) {
      const response = await worker.fetch(new Request('https://' + previewHost + pathname, { method }), env);
      assert.equal(response.status, 503, pathname + ' ' + method);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      assert.equal((await response.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    }
    assert.equal(networkCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('Preview native routes never fall back to production Supabase bindings', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('no Supabase request expected'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://production.supabase.co',
      SUPABASE_SECRET_KEY: 'production-only-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_PRODUCTION_BINDINGS_PRESENT');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview native routes fail closed when production and Preview tenant IDs collide', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('collision must be rejected before storage access'); };
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), {
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-key',
      RECRUITOS_PREVIEW_TENANT_ID: tenantId,
      RECRUITOS_TENANT_ID: tenantId,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'TENANT_BINDING_COLLISION');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview native routes reject a shared production Supabase project or service key', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Preview collision must be rejected before storage access'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), {
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://same.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'same-service-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      SUPABASE_URL: 'https://same.supabase.co',
      SUPABASE_SECRET_KEY: 'same-service-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_SUPABASE_PROJECT_COLLISION');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('production protected routes reject a tenant selector until the selector rollout is enabled', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('tenant selection must be rejected before storage access'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/workspace', {
      headers: { 'x-recruitos-tenant-id': '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43' },
    }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'TENANT_SELECTION_DISABLED');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test('Preview rejects production credential bindings even when their values differ', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('Preview must fail before any upstream or Supabase call'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native'), {
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
      SUPABASE_URL: 'https://production.supabase.co',
      SUPABASE_SECRET_KEY: 'production-only-key',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false',
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_PRODUCTION_BINDINGS_PRESENT');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test('production API origin overrides require an exact host allowlist', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/allowlist-test'), {
      RECRUITOS_API_ORIGIN: 'https://unexpected.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error, 'RecruitOS API origin is misconfigured.');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview API origin requires an exact Preview host allowlist', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return Response.json({ ok: true }); };
  try {
    for (const env of [
      { ...isolatedPreviewBindings(), RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test' },
      { ...isolatedPreviewBindings(), RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test', RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'other.example.test' },
    ]) {
      const response = await worker.fetch(new Request('https://' + previewHost + '/api/allowlist-test'), {
        ...env,
        ASSETS: { fetch: () => Response.error() },
      });
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error, 'RecruitOS API origin is misconfigured.');
    }
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('native API health carries a Cloudflare execution marker for release smoke checks', async () => {
  const response = await worker.fetch(new Request('https://' + productionHost + '/api/health'), {
    RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED: 'true',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_ALLOWED_ORIGINS: 'https://app.example.test',
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('x-recruitos-api-runtime'), 'cloudflare-worker');
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('Node/Render fallback health cannot satisfy the native Cloudflare release marker', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ status: 'ok' });
  try {
    const response = await worker.fetch(
      new Request('https://' + productionHost + '/api/health'),
      { ASSETS: { fetch: () => Response.error() } },
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('x-recruitos-api-runtime'), null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('rejects noncanonical API prefixes while preserving case-sensitive resource IDs', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    return Response.json({ ok: true });
  };
  try {
    for (const pathname of [
      '/API/not-yet-native',
      '/%61pi/not-yet-native',
      '/api%2fnot-yet-native',
      '/api//not-yet-native',
    ]) {
      const response = await worker.fetch(new Request('https://' + productionHost + pathname), {
        RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
        RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
        ASSETS: { fetch: async () => { assetCalls += 1; return new Response('SPA asset'); } },
      });
      assert.equal(response.status, 404, pathname);
      assert.equal(response.headers.get('cache-control'), 'no-store', pathname);
    }
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);

    let forwardedUrl = '';
    globalThis.fetch = async (request) => {
      forwardedUrl = request.url;
      return Response.json({ ok: true });
    };
    const caseSensitiveId = await worker.fetch(new Request('https://' + productionHost + '/api/roles/Owner-ABC'), {
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.recruitos.example',
    });
    assert.equal(caseSensitiveId.status, 200);
    assert.equal(forwardedUrl, 'https://api.recruitos.example/api/roles/Owner-ABC');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Worker reserves Gemini generation and fails closed while its route flag is disabled', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Disabled Gemini route must not reach Render or a provider.'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/gemini/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'jd', prompt: 'Draft a role description.' }),
    }), {
      RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED: 'false',
      RECRUITOS_API_ORIGIN: 'https://api.example.test',
      RECRUITOS_API_ORIGIN_ALLOWED_HOST: 'api.example.test',
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'GEMINI_ROUTES_DISABLED');
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled Gemini generation fails closed before upstream access when the production secret is absent', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Missing Gemini secret must fail before network access.'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/gemini/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'jd', prompt: 'Draft a role description.' }),
    }), {
      RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-service-role-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview rejects production Gemini credentials and requires a distinct Preview key', async () => {
  const originalFetch = globalThis.fetch;
  let networkCalls = 0;
  globalThis.fetch = async () => { networkCalls += 1; throw new Error('Preview Gemini key collision must fail before network access.'); };
  const common = {
    RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED: 'true',
    RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
    RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://recruitos-preview.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role-key',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
  };
  try {
    const sameKey = await worker.fetch(new Request('https://' + previewHost + '/api/ai/gemini/generate', { method: 'POST' }), {
      ...common,
      GEMINI_API_KEY: 'shared-production-preview-key',
      RECRUITOS_PREVIEW_GEMINI_API_KEY: 'shared-production-preview-key',
    });
    assert.equal(sameKey.status, 503);
    assert.equal((await sameKey.json()).code, 'PREVIEW_GEMINI_KEY_COLLISION');

    const productionOnly = await worker.fetch(new Request('https://' + previewHost + '/api/ai/gemini/generate', { method: 'POST' }), {
      ...common,
      GEMINI_API_KEY: 'production-only-key',
    });
    assert.equal(productionOnly.status, 503);
    assert.equal((await productionOnly.json()).code, 'PREVIEW_PRODUCTION_BINDINGS_PRESENT');
    assert.equal(networkCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test('an unmarked custom-domain Preview cannot bypass the shared-database write guard', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Preview write must fail before network access.'); };
  try {
    const response = await worker.fetch(new Request('https://preview.recruitos.example/api/auth/login', { method: 'POST' }), {
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-service-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: { fetch: async () => { assetCalls += 1; return new Response('asset'); } },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('an unknown deployment marker on the Production hostname is treated as Preview and fails closed', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Unknown marker must fail closed before network access.'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/login', { method: 'POST' }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'prod',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-service-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: { fetch: async () => { assetCalls += 1; return new Response('asset'); } },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test('Preview legacy fallback blocks non-GET API writes while database projects are shared', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native', { method: 'POST' }), {
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
      RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.ok(body.reasons.includes('PREVIEW_SUPABASE_PROJECT_COLLISION'));
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Preview legacy fallback blocks non-GET API writes when isolation attestations are missing', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native', { method: 'PATCH' }), {
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
      RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.ok(body.reasons.includes('PREVIEW_DATABASE_ISOLATION_NOT_VERIFIED'));
    assert.ok(body.reasons.includes('PREVIEW_TENANT_ISOLATION_NOT_VERIFIED'));
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test('Preview legacy fallback blocks writes when the Production tenant reference is missing despite attestations', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/not-yet-native', { method: 'PATCH' }), {
      RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test',
      RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST: 'preview-api.example.test',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://bbbbbbbbbbbbbbbbbbbb.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.ok(body.reasons.includes('PREVIEW_PRODUCTION_TENANT_REFERENCE_INVALID'));
    assert.equal(upstreamCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('a Production marker inherited by a branch Preview cannot bypass the Preview write guard', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('Branch Preview write must fail before network access.'); };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/login', { method: 'POST' }), {
      RECRUITOS_DEPLOYMENT_ENVIRONMENT: 'production',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_PREVIEW_SUPABASE_URL: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-only-service-key',
      RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
      RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL_REFERENCE: 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co',
      RECRUITOS_PREVIEW_DATABASE_ISOLATION_VERIFIED: 'true',
      RECRUITOS_PREVIEW_TENANT_ISOLATION_VERIFIED: 'true',
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: { fetch: async () => { assetCalls += 1; return new Response('asset'); } },
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN');
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);
  } finally { globalThis.fetch = originalFetch; }
});
