import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.js'

const productionHost = 'recruitos.recruitos-app.workers.dev'
const previewHost = 'pr-123.recruitos.recruitos-app.workers.dev'

test('proxies API requests to configured preview API and preserves method, headers, body, and JSON response', async () => {
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (request) => { captured = request; return Response.json({ setupRequired: false }) }
  try {
    const request = new Request('https://' + previewHost + '/api/auth/setup-status?check=1', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Test': 'proxy' }, body: JSON.stringify({ value: 1 }) })
    const response = await worker.fetch(request, { RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test', ASSETS: { fetch: () => Response.error() } })
    assert.equal(captured.url, 'https://preview-api.example.test/api/auth/setup-status?check=1')
    assert.equal(captured.method, 'POST')
    assert.equal(captured.headers.get('x-test'), 'proxy')
    assert.equal(await captured.text(), JSON.stringify({ value: 1 }))
    assert.deepEqual(await response.json(), { setupRequired: false })
    assert.equal(response.status, 200)
  } finally { globalThis.fetch = originalFetch }
})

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
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/health'), { ASSETS: { fetch: () => Response.error() } })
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
    assert.deepEqual(await response.json(), { error: 'This RecruitOS preview is not connected to an isolated test API yet. Production API access is intentionally blocked.' })
    assert.equal(called, false)
  } finally { globalThis.fetch = originalFetch }
})


test('uses an explicitly configured production API origin instead of the legacy fallback', async () => {
  const originalFetch = globalThis.fetch
  let target
  globalThis.fetch = async (request) => { target = new URL(request.url).origin; return Response.json({ ok: true }) }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/health'), {
      RECRUITOS_API_ORIGIN: 'https://api.recruitos.example',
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
    for (const origin of ['javascript:alert(1)', 'https://user:pass@api.example.test', 'https://api.example.test/base']) {
      const response = await worker.fetch(new Request('https://' + productionHost + '/api/health'), {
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
    const target = new URL(url);
    if (target.pathname === '/rest/v1/workspace_memberships') return Response.json([{ status: 'active' }])
    calls.push({ target, init })
    if (target.pathname === '/rest/v1/workspace_stores') return Response.json([{ payload: [] }])
    throw new Error('unexpected Supabase route')
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/setup-status'), {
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
    const target = new URL(url);
    if (target.pathname === '/rest/v1/workspace_memberships') return Response.json([{ status: 'active' }])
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

test('routes first-owner setup through the gated atomic Supabase RPC and creates a Worker session', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    if (target.pathname === '/rest/v1/workspace_memberships') return Response.json([{ status: 'active' }]);
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'GET') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ payload: [] }]);
      if (key === 'eq.roles') return Response.json([{ payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.audit-events') return Response.json([{ payload: [] }]);
    }
    if (target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner') {
      const body = JSON.parse(init.body);
      return Response.json({ created: true, users: [body.p_user] });
    }
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'POST') return new Response(null, { status: 204 });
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
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner'));
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/recruitos_sessions' && call.init.method === 'POST'));
    const rpc = calls.find((call) => call.target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner');
    assert.equal(JSON.parse(rpc.init.body).p_tenant_id, tenantId);
  } finally { globalThis.fetch = originalFetch; }
});

test('serves Worker-native documents only behind the document feature flag and a valid durable session', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const target = new URL(url);
    if (target.pathname === '/rest/v1/workspace_memberships') return Response.json([{ status: 'active' }]);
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

test('stores Worker-native candidate CV uploads encrypted in tenant-scoped Supabase Storage', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (target.pathname === '/rest/v1/workspace_memberships') return Response.json([{ status: 'active' }]);
    if (target.pathname === '/rest/v1/workspace_stores' && init.method !== 'POST') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.roles') return Response.json([{ payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Candidates'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.documents') return Response.json([{ payload: [] }]);
      if (key === 'eq.workspace') return Response.json([{ payload: { candidates: [{ id: 'candidate-1', name: 'Candidate' }] } }]);
    }
    if (target.pathname.startsWith('/storage/v1/object/recruitos-private-documents/')) {
      assert.equal(init.method, 'POST');
      assert.equal(init.headers.Authorization, 'Bearer server-only-test-key');
      assert.equal(init.headers['x-upsert'], 'false');
      const encrypted = new Uint8Array(init.body);
      assert.deepEqual([...encrypted.subarray(0, 4)], [0x52, 0x46, 0x53, 0x31]);
      assert.equal(new TextDecoder().decode(encrypted).includes('hello'), false);
      assert.ok(target.pathname.includes(tenantId));
      return new Response(null, { status: 200 });
    }
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'POST') return new Response(null, { status: 204 });
    throw new Error('unexpected Supabase route: ' + target.pathname);
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/documents', {
      method: 'POST',
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        document: {
          id: 'cv-private-1', title: 'Candidate CV', type: 'Candidate CV',
          relatedRecordType: 'Candidates', relatedRecordId: 'candidate-1',
          candidateId: 'candidate-1', candidateIds: ['candidate-1'],
          candidate: 'Candidate', relatedTo: 'Candidate',
          fileData: 'data:text/plain;base64,aGVsbG8=',
        },
      }),
    }), {
      RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      RECRUITOS_PRIVATE_DOCUMENTS_BUCKET: 'recruitos-private-documents',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.document.privateFile, true);
    assert.equal(body.document.fileData, undefined);
    assert.ok(body.document.privateFileKey);
    assert.ok(calls.some((call) => call.target.pathname.startsWith('/storage/v1/object/recruitos-private-documents/')));
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/workspace_memberships'));
  } finally { globalThis.fetch = originalFetch; }
});

test('serves Worker-native workspace API only behind its explicit feature flag', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  globalThis.fetch = async (url) => {
    const target = new URL(url);
    if (target.pathname === '/rest/v1/workspace_memberships') return Response.json([{ status: 'active' }]);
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
