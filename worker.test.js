import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import worker from './worker.js'

const productionHost = 'recruitos.recruitos-app.workers.dev'
const previewHost = 'pr-123.recruitos.recruitos-app.workers.dev'

function tenantQueryValue(target, key) {
  return String(target.searchParams.get(key) || '').replace(/^eq\./, '')
}

test('proxies API requests to configured preview API and preserves method, headers, body, and JSON response', async () => {
  const originalFetch = globalThis.fetch
  let captured
  globalThis.fetch = async (request) => { captured = request; return Response.json({ setupRequired: false }) }
  try {
    const request = new Request('https://' + previewHost + '/api/auth/setup-status?check=1', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Test': 'proxy' }, body: JSON.stringify({ value: 1 }) })
    const response = await worker.fetch(request, { RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218', RECRUITOS_PREVIEW_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.example.test', ASSETS: { fetch: () => Response.error() } })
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

test('preserves upstream rate-limit status and Retry-After and logs safe diagnostics', async () => {
  const originalFetch = globalThis.fetch
  const originalWarn = console.warn
  let warning
  console.warn = (...args) => { warning = args }
  globalThis.fetch = async () => Response.json({ error: 'slow down' }, { status: 429, headers: { 'Retry-After': '45', 'X-Request-Id': 'upstream-req-123' } })
  try {
    const request = new Request('https://' + productionHost + '/api/auth/setup-status?secret=should-not-log', { headers: { 'CF-Ray': 'ray-test-123' } })
    const response = await worker.fetch(request, { ASSETS: { fetch: () => Response.error() } })
    assert.equal(response.status, 429)
    assert.equal(response.headers.get('retry-after'), '45')
    assert.deepEqual(await response.json(), { error: 'slow down' })
    assert.equal(warning[0], '[RecruitOS API upstream response]')
    assert.deepEqual(warning[1], { status: 429, path: '/api/auth/setup-status', retryAfter: '45', cfRay: 'ray-test-123', upstreamRequestId: 'upstream-req-123' })
  } finally { globalThis.fetch = originalFetch; console.warn = originalWarn }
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
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), { RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218', RECRUITOS_PREVIEW_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', ASSETS: { fetch: () => Response.error() } })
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
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init) => {
    const target = new URL(url)
    calls.push({ target, init })
    if (target.pathname === '/rest/v1/workspace_stores') return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [] }])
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
    const target = new URL(url)
    calls.push({ target, init })
    if (target.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: '66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0', expires_at: '2099-01-01T00:00:00.000Z' }])
    }
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key')
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }])
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantId, store_key: 'roles', payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }])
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
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'GET') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [] }]);
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantId, store_key: 'roles', payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.audit-events') return Response.json([{ tenant_id: tenantId, store_key: 'audit-events', payload: [] }]);
    }
    if (target.pathname === '/rest/v1/rpc/recruitos_bootstrap_workspace_owner') {
      const body = JSON.parse(init.body);
      return Response.json({ created: true, users: [body.p_user] });
    }
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'POST') return new Response(null, { status: 204 });
    if (target.pathname === '/rest/v1/rpc/recruitos_create_worker_session' && init.method === 'POST') return new Response(null, { status: 204 });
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
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/rpc/recruitos_create_worker_session' && call.init.method === 'POST'));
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
    calls.push({ target, init });
    if (!target.pathname.startsWith('/rest/v1/')) return Response.json({ legacy: true });
    if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: '66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0', expires_at: '2099-01-01T00:00:00.000Z' }]);
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantId, store_key: 'roles', payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Candidates'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.documents') return Response.json([{ tenant_id: tenantId, store_key: 'documents', payload: [{ id: 'cv-1', title: 'CV', type: 'Candidate CV' }] }]);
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

test('serves Worker-native workspace API only behind its explicit feature flag', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  globalThis.fetch = async (url) => {
    const target = new URL(url);
    if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: '66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0', expires_at: '2099-01-01T00:00:00.000Z' }]);
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{ id: userId, name: 'Owner', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantId, store_key: 'roles', payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Candidates'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.workspace') return Response.json([{ tenant_id: tenantId, store_key: 'workspace', payload: { clients: [{ id: 'client-1' }], candidates: [{ id: 'candidate-1' }] } }]);
      if (key === 'eq.settings') return Response.json([{ tenant_id: tenantId, store_key: 'settings', payload: {} }]);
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


test('serves Worker-native billing routes only behind the explicit billing feature flag', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: '66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0', expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.settings') return Response.json([{ tenant_id: tenantId, store_key: 'settings', payload: { billing: { planId: 'growth' } } }]);
    }
    throw new Error('unexpected Supabase route');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43) },
    }), {
      RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.checkoutAvailable, false);
    assert.equal(body.plan.id, 'growth');
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/recruitos_sessions'));
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/workspace_stores' && call.target.searchParams.get('store_key') === 'eq.settings'));
    assert.ok(calls.every((call) => call.init.headers?.Authorization === 'Bearer server-only-test-key'));
  } finally { globalThis.fetch = originalFetch; }
});

test('keeps Worker billing routes on the legacy API until the billing feature flag is enabled', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamTarget;
  globalThis.fetch = async (request) => {
    upstreamTarget = new URL(request.url).origin;
    return Response.json({ checkoutAvailable: 'legacy' });
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription'), {
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    assert.equal(upstreamTarget, 'https://recruitos-api.onrender.com');
    assert.deepEqual(await response.json(), { checkoutAvailable: 'legacy' });
  } finally { globalThis.fetch = originalFetch; }
});


test('serves owner-only Worker backup export only behind its explicit feature flag', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const modules = ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings'];
  const stores = {
    users: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }],
    workspace: { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: { Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [] } },
    documents: [],
    roles: [{ id: 'owner', name: 'Agency Owner', modules, canEdit: true, canManageTeam: true }],
    settings: {},
    'audit-events': [],
  };
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.hostname === 'legacy-api.example.test' || target.hostname === 'recruitos-api.onrender.com') {
      return Response.json({ legacy: true });
    }
    if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: '66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0', expires_at: '2099-01-01T00:00:00.000Z' }]);
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'GET') {
      const key = target.searchParams.get('store_key')?.replace('eq.', '');
      return stores[key] === undefined ? Response.json([]) : Response.json([{ tenant_id: tenantId, store_key: key, payload: stores[key] }]);
    }
    if (target.pathname === '/rest/v1/rpc/recruitos_export_ai_credit_ledger') return Response.json({ total: 0, entries: [] });
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'POST') {
      const row = JSON.parse(init.body)[0];
      stores[row.store_key] = row.payload;
      return new Response(null, { status: 201 });
    }
    throw new Error('unexpected backup route fetch: ' + target.pathname);
  };
  try {
    const disabled = await worker.fetch(new Request('https://' + productionHost + '/api/backup'), {
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(disabled.status, 200);
    assert.deepEqual(await disabled.json(), { legacy: true });
    assert.equal(calls.length, 1);
    calls.length = 0;

    const response = await worker.fetch(new Request('https://' + productionHost + '/api/backup', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43) },
    }), {
      RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      RECRUITOS_BACKUP_SIGNING_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    const { backup } = await response.json();
    assert.equal(backup.schemaVersion, 'recruitos-backup-v2');
    assert.equal(backup.tenantId, tenantId);
    assert.equal(backup.integrity.algorithm, 'HMAC-SHA-256');
    assert.equal(backup.integrity.keyVersion, 1);
    assert.equal(backup.userDirectory[0].email, 'owner@example.test');
    assert.equal('passwordHash' in backup.userDirectory[0], false);
    assert.ok(calls.some((call) => call.target.pathname === '/rest/v1/rpc/recruitos_export_ai_credit_ledger'));
    assert.equal(stores['audit-events'][0].action, 'exported');
  } finally { globalThis.fetch = originalFetch; }
});


test('uses a request tenant selector only when enabled and scopes session lookup to that tenant', async () => {
  const originalFetch = globalThis.fetch;
  const tenantA = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const tenantB = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = new URL(url);
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/recruitos_sessions') {
      assert.equal(target.searchParams.get('tenant_id'), `eq.${tenantB}`);
      return Response.json([{ tenant_id: tenantB, user_id: userId, token_hash: '66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0', expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (target.pathname === '/rest/v1/workspace_stores') {
      assert.equal(target.searchParams.get('tenant_id'), `eq.${tenantB}`);
      assert.equal(target.searchParams.get('store_key'), 'eq.users');
      return Response.json([{ tenant_id: tenantB, store_key: 'users', payload: [{ id: userId, name: 'Tenant B Owner', roleId: 'owner', isOwner: true, active: true }] }]);
    }
    throw new Error('unexpected tenant-scoped request');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43), 'X-RecruitOS-Tenant-Id': tenantB },
    }), {
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
      RECRUITOS_TENANT_ID: tenantA,
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.id, userId);
    assert.equal(calls.length, 2);
  } finally { globalThis.fetch = originalFetch; }
});

test('rejects request tenant selection when disabled', async () => {
  let called = false;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { called = true; return Response.json([]); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
      headers: { 'X-RecruitOS-Tenant-Id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'TENANT_SELECTION_DISABLED');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('fails closed on preview tenant collision and forbids preview tenant header overrides', async () => {
  const previewHost = 'recruitos-preview.recruitos-app.workers.dev';
  const collision = await worker.fetch(new Request('https://' + previewHost + '/api/auth/session'), {
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_PREVIEW_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    ASSETS: { fetch: () => Response.error() },
  });
  assert.equal(collision.status, 503);
  assert.equal((await collision.json()).code, 'PREVIEW_TENANT_NOT_ISOLATED');

  const override = await worker.fetch(new Request('https://' + previewHost + '/api/auth/session', {
    headers: { 'X-RecruitOS-Tenant-Id': 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
  }), {
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    RECRUITOS_PREVIEW_TENANT_ID: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    ASSETS: { fetch: () => Response.error() },
  });
  assert.equal(override.status, 403);
  assert.equal((await override.json()).code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');
});

test('isolates concurrent Worker auth requests across two selected tenants', async () => {
  const originalFetch = globalThis.fetch;
  const tenantA = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const tenantB = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const defaultTenantId = '4c3a2b1d-8e7f-4a6b-9c0d-123456789abc';
  const userA = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const userB = 'a2c5e3d0-5b2a-4d4e-8f10-112233445566';
  const calls = [];

  globalThis.fetch = async (url) => {
    const target = new URL(url);
    const tenantId = tenantQueryValue(target, 'tenant_id');
    calls.push({ target, tenantId });
    await Promise.resolve();

    if (target.pathname === '/rest/v1/recruitos_sessions') {
      const userId = tenantId === tenantA ? userA : tenantId === tenantB ? userB : null;
      return Response.json(userId ? [{
        tenant_id: tenantId,
        user_id: userId,
        token_hash: tenantId === tenantA
          ? '66d34fba71f8f450f7e45598853e53bfc23bbd129027cbb131a2f4ffd7878cd0'
          : 'f01b57226261ae3756b93936e1c4e6b849f9a5b0933fa3b91843bf4195b9d964',
        expires_at: '2099-01-01T00:00:00.000Z',
      }] : []);
    }

    if (target.pathname === '/rest/v1/workspace_stores') {
      const storeKey = tenantQueryValue(target, 'store_key');
      if (storeKey === 'users') {
        const userId = tenantId === tenantA ? userA : tenantId === tenantB ? userB : null;
        if (!userId) return Response.json([]);
        return Response.json([{
          tenant_id: tenantId,
          store_key: storeKey,
          payload: [{
            id: userId,
            name: tenantId === tenantA ? 'Tenant A Owner' : 'Tenant B Owner',
            email: tenantId === tenantA ? 'owner-a@example.test' : 'owner-b@example.test',
            roleId: 'owner',
            isOwner: true,
            active: true,
          }],
        }]);
      }
      if (storeKey === 'roles') {
        return Response.json([{
          tenant_id: tenantId,
          store_key: storeKey,
          payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }],
        }]);
      }
    }
    throw new Error('unexpected Supabase request: ' + target.pathname);
  };

  const env = {
    RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
    RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
    SUPABASE_URL: 'https://recruitos-staging.supabase.co',
    SUPABASE_SECRET_KEY: 'server-only-test-key',
    RECRUITOS_TENANT_ID: defaultTenantId,
    ASSETS: { fetch: () => Response.error() },
  };

  try {
    const [responseA, responseB] = await Promise.all([
      worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
        headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43), 'X-RecruitOS-Tenant-ID': tenantA.toUpperCase() },
      }), env),
      worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
        headers: { Cookie: 'recruitos_session=' + 'b'.repeat(43), 'X-RecruitOS-Tenant-ID': tenantB.toUpperCase() },
      }), env),
    ]);

    assert.equal(responseA.status, 200);
    assert.equal(responseB.status, 200);
    assert.equal((await responseA.json()).user.id, userA);
    assert.equal((await responseB.json()).user.id, userB);
    assert.equal(calls.length, 6);
    assert.equal(calls.filter((call) => call.tenantId === tenantA).length, 3);
    assert.equal(calls.filter((call) => call.tenantId === tenantB).length, 3);
    assert.equal(calls.some((call) => call.tenantId === defaultTenantId), false);
    assert.ok(calls.every((call) => call.tenantId === tenantA || call.tenantId === tenantB));
    assert.ok(calls.every((call) => call.target.searchParams.get('tenant_id') === 'eq.' + call.tenantId));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('fails closed instead of proxying an enabled Worker backup route when the tenant user store is missing', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const calls = [];
  let legacyCalls = 0;
  globalThis.fetch = async (input, init = {}) => {
    const target = new URL(input);
    calls.push({ target, init });
    if (target.hostname === 'legacy-api.example.test') {
      legacyCalls += 1;
      return Response.json({ legacy: true });
    }
    if (target.pathname === '/rest/v1/workspace_stores' && init.method === 'GET') {
      return Response.json([]);
    }
    throw new Error('unexpected backup fail-closed fetch: ' + target.pathname);
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/backup', {
      headers: { Cookie: 'recruitos_session=' + 'a'.repeat(43) },
    }), {
      RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'test-only-service-role-placeholder',
      RECRUITOS_TENANT_ID: tenantId,
      RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      RECRUITOS_BACKUP_SIGNING_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });

    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'BACKUP_AUTH_STORE_UNAVAILABLE');
    assert.equal(legacyCalls, 0, 'enabled Worker backup routes must never fall through to the legacy API');
    assert.equal(calls.length, 1, 'authentication must stop after the missing tenant users store');
    assert.equal(calls[0].target.pathname, '/rest/v1/workspace_stores');
    assert.equal(calls[0].target.searchParams.get('tenant_id'), 'eq.' + tenantId);
    assert.equal(calls[0].target.searchParams.get('store_key'), 'eq.users');
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('serves Supabase platform readiness from the Worker without contacting the legacy API', async () => {
  const originalFetch = globalThis.fetch
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input)
    calls.push({ url, init })
    assert.equal(url.hostname, 'recruitos-staging.supabase.co')
    if (url.pathname.endsWith('/agencies')) return Response.json([{ id: tenantId }])
    return Response.json([])
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/platform-readiness'), {
      RECRUITOS_TENANT_ID: tenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const body = await response.json()
    assert.equal(body.runtime, 'cloudflare-workers')
    assert.equal(body.status, 'ready')
    assert.ok(Object.values(body.checks).every(Boolean))
    assert.equal(calls.length, 6)
    assert.equal(calls.some(({ url }) => url.hostname.includes('onrender.com')), false)
  } finally { globalThis.fetch = originalFetch }
})

test('fails Worker platform readiness when a required Supabase table is unavailable', async () => {
  const originalFetch = globalThis.fetch
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  globalThis.fetch = async (input) => {
    const url = new URL(input)
    if (url.pathname.endsWith('/agencies')) return Response.json([{ id: tenantId }])
    if (url.pathname.endsWith('/recruitos_sessions')) return Response.json({ message: 'missing relation' }, { status: 404 })
    return Response.json([])
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/platform-readiness'), {
      RECRUITOS_TENANT_ID: tenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
    })
    assert.equal(response.status, 503)
    const body = await response.json()
    assert.equal(body.code, 'PLATFORM_READINESS_NOT_READY')
    assert.equal(body.checks.sessions, false)
  } finally { globalThis.fetch = originalFetch }
})

test('restricts platform readiness to GET without contacting Supabase', async () => {
  const originalFetch = globalThis.fetch
  let called = false
  globalThis.fetch = async () => { called = true; throw new Error('must not query Supabase') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/platform-readiness', { method: 'POST' }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
    })
    assert.equal(response.status, 405)
    assert.equal(response.headers.get('allow'), 'GET')
    assert.equal(called, false)
  } finally { globalThis.fetch = originalFetch }
})

test('serves Worker-native platform-admin workspace registry without Render fallback', async () => {
  const originalFetch = globalThis.fetch
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566'
  const token = 'session-token-abcdefghijklmnopqrstuvwxyz'
  const tokenHash = createHash('sha256').update(token).digest('hex')
  const calls = []
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input)
    calls.push({ url, init })
    assert.equal(url.hostname, 'recruitos-staging.supabase.co')
    if (url.pathname.endsWith('/workspace_stores')) {
      if (url.searchParams.has('store_key')) {
        return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{
          id: userId, name: 'Platform Admin', email: 'admin@example.com', active: true,
        }] }])
      }
      return Response.json([{ tenant_id: tenantId, store_key: 'users', updated_at: '2026-11-27T00:00:00Z' }])
    }
    if (url.pathname.endsWith('/recruitos_sessions')) {
      return Response.json([{
        tenant_id: tenantId,
        user_id: userId,
        token_hash: tokenHash,
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      }])
    }
    if (url.pathname.endsWith('/workspace_memberships')) {
      return Response.json([{ tenant_id: tenantId, user_id: userId, status: 'active' }])
    }
    if (url.pathname.endsWith('/platform_admins')) {
      if (init.method === 'POST') return new Response(null, { status: 204 })
      return Response.json([{ email: 'admin@example.com', status: 'active' }])
    }
    if (url.pathname.endsWith('/agencies')) {
      return Response.json([{
        id: tenantId, name: 'Current workspace',
        created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z',
      }])
    }
    if (url.pathname.endsWith('/platform_admin_audit_events')) return new Response(null, { status: 204 })
    throw new Error('Unexpected Supabase request: ' + url.pathname)
  }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/platform-admin/workspaces', {
      headers: { Cookie: 'recruitos_session=' + token },
    }), {
      RECRUITOS_TENANT_ID: tenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_PLATFORM_ADMIN_EMAILS: 'admin@example.com',
      RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true',
    })
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.workspaces.length, 1)
    assert.equal(body.workspaces[0].isCurrentTenant, true)
    assert.equal(body.workspaces[0].activeMembers, 1)
    assert.equal(calls.some(({ url }) => url.hostname.includes('onrender.com')), false)
    assert.ok(calls.every(({ init }) => init.headers?.Authorization === 'Bearer server-only-test-secret'))
  } finally { globalThis.fetch = originalFetch }
})

test('fails closed on a missing platform-admin auth store instead of proxying to Render', async () => {
  const originalFetch = globalThis.fetch
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  let calls = 0
  globalThis.fetch = async () => { calls += 1; return Response.json([]) }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/platform-admin/workspaces', {
      headers: { Cookie: 'recruitos_session=session-token-abcdefghijklmnopqrstuvwxyz' },
    }), {
      RECRUITOS_TENANT_ID: tenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true',
    })
    assert.equal(response.status, 503)
    assert.equal((await response.json()).code, 'PLATFORM_ADMIN_AUTH_STORE_UNAVAILABLE')
    assert.equal(calls, 1)
  } finally { globalThis.fetch = originalFetch }
})


test('returns 501 for enabled Cashfree route without a Worker handler instead of proxying to Render', async () => {
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls += 1; throw new Error('legacy proxy must not run') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/cashfree/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      CASHFREE_CLIENT_ID: 'test-client',
      CASHFREE_CLIENT_SECRET: 'test-secret',
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    })
    assert.equal(response.status, 501)
    assert.equal((await response.json()).code, 'WORKER_ROUTE_NOT_IMPLEMENTED')
    assert.equal(calls, 0)
  } finally { globalThis.fetch = originalFetch }
})

test('routes unsupported AI-ledger write through the Worker fail-closed gate', async () => {
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls += 1; throw new Error('legacy proxy must not run') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/ai-ledger', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    })
    assert.equal(response.status, 501)
    const body = await response.json()
    assert.equal(body.code, 'WORKER_ROUTE_NOT_IMPLEMENTED')
    assert.equal(body.routeGroup, 'billing-read')
    assert.equal(calls, 0)
  } finally { globalThis.fetch = originalFetch }
})


test('blocks isolate-local Worker subscription mutations until the durable AI Billing contract exists', async () => {
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = async () => { calls += 1; throw new Error('neither Supabase mutation nor legacy proxy is allowed') }
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'start_trial' }),
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    })
    assert.equal(response.status, 501)
    assert.equal((await response.json()).code, 'SUBSCRIPTION_MUTATIONS_NOT_READY')
    assert.equal(calls, 0)
  } finally { globalThis.fetch = originalFetch }
})


test('enabled Worker Gemini route requires the secret and never falls through to Render', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => { upstreamCalls += 1; throw new Error('legacy proxy must not run'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Cookie': 'recruitos_session=session-token-abcdefghijklmnopqrstuvwxyz' },
      body: JSON.stringify({ task: 'jd', prompt: 'Draft a role brief.' }),
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
    assert.ok(body.missingBindings.includes('GEMINI_API_KEY'));
    assert.equal(upstreamCalls, 0);
    assert.equal(JSON.stringify(body).includes('server-only-test-secret'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('registered Worker Gemini route fails closed on missing tenant users store without calling Render', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname.endsWith('/workspace_stores')) return Response.json([]);
    if (url.hostname === 'legacy-api.example.test') throw new Error('legacy proxy must not run');
    throw new Error('unexpected request: ' + url.pathname);
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': 'recruitos_session=session-token-abcdefghijklmnopqrstuvwxyz',
        'Idempotency-Key': '123e4567-e89b-42d3-a456-426614174000',
      },
      body: JSON.stringify({ task: 'jd', prompt: 'Draft a role brief.' }),
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      GEMINI_API_KEY: 'fake-gemini-secret-not-real',
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'AI_AUTH_STORE_UNAVAILABLE');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.searchParams.get('tenant_id'), 'eq.9d2aa51c-c29c-4602-8d2c-60a19c482218');
    assert.equal(calls.some(({ url }) => url.hostname === 'legacy-api.example.test'), false);
  } finally { globalThis.fetch = originalFetch; }
});


test('Worker TXT resume extraction is separately gated, needs no Gemini secret, and fails closed without its auth store', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/workspace_stores') return Response.json([]);
    if (url.hostname === 'legacy-api.example.test') throw new Error('resume extraction must never fall through to Render');
    throw new Error('unexpected request: ' + url.pathname);
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/extract-resume', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': 'recruitos_session=session-token-abcdefghijklmnopqrstuvwxyz',
      },
      body: JSON.stringify({ fileName: 'resume.txt', dataUrl: 'data:text/plain;base64,SGVsbG8=' }),
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'AI_AUTH_STORE_UNAVAILABLE');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.pathname, '/rest/v1/workspace_stores');
    assert.equal(calls[0].url.searchParams.get('tenant_id'), 'eq.9d2aa51c-c29c-4602-8d2c-60a19c482218');
    assert.equal(calls.some(({ url }) => url.hostname === 'legacy-api.example.test'), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled Worker TXT resume extraction keeps unsupported methods inside the Worker', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('method rejection must happen before Supabase'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/extract-resume', {
      method: 'GET',
      headers: { Cookie: 'recruitos_session=session-token-abcdefghijklmnopqrstuvwxyz' },
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Worker billing entitlement and AI-ledger reads use the tenant-scoped durable RPC without Render or JSON settings', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const token = 'billing-read-session-token-abcdefghijklmnopqrstuvwxyz';
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const calls = [];
  const rpcBodies = [];
  const snapshot = {
    available: true,
    subscriptionAvailable: true,
    entitlementActive: true,
    subscription: { status: 'trialing', planVersionId: '123e4567-e89b-42d3-a456-426614174001', revision: 1 },
    plan: { id: '123e4567-e89b-42d3-a456-426614174000', name: 'Growth', status: 'active', version: 1, entitlements: { aiAssistant: true } },
    aiCredits: {
      month: '2026-11', includedCredits: 100, usedCredits: 4, remainingIncludedCredits: 96,
      byTask: { jd: 4 }, updatedAt: '2026-11-28T00:00:00Z',
      bucketBalances: { included: 96, purchased: null, admin: null, unmetered: null }, enforcementEnabled: true,
    },
    entries: [{ id: 'entry-1', entryType: 'usage', bucket: 'included', creditsDelta: -4 }],
    totalEntries: 1,
  };
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: tokenHash, expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/workspace_stores') {
      assert.equal(url.searchParams.get('tenant_id'), 'eq.' + tenantId);
      assert.equal(url.searchParams.get('store_key'), 'eq.users');
      return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{ id: userId, isOwner: true, active: true }] }]);
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/rpc/recruitos_billing_read') {
      rpcBodies.push(JSON.parse(init.body));
      return Response.json(snapshot);
    }
    if (url.hostname === 'legacy-api.example.test' || url.hostname === 'recruitos-api.onrender.com') {
      throw new Error('billing reads must never proxy to Render');
    }
    throw new Error('unexpected billing read request: ' + url.origin + url.pathname);
  };
  try {
    const env = {
      RECRUITOS_TENANT_ID: tenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    };
    const entitlements = await worker.fetch(new Request('https://' + productionHost + '/api/billing/entitlements', {
      method: 'GET', headers: { Cookie: 'recruitos_session=' + token },
    }), env);
    assert.equal(entitlements.status, 200);
    const entitlementBody = await entitlements.json();
    assert.equal(entitlementBody.plan.version, 1);
    assert.equal(entitlementBody.entitlements.aiAssistant, true);
    assert.equal(entitlementBody.aiCredits.remaining, 96);
    assert.equal(entitlementBody.usage.aiCredits, 4);

    const ledger = await worker.fetch(new Request('https://' + productionHost + '/api/billing/ai-ledger?limit=20', {
      method: 'GET', headers: { Cookie: 'recruitos_session=' + token },
    }), env);
    assert.equal(ledger.status, 200);
    const ledgerBody = await ledger.json();
    assert.equal(ledgerBody.entries.length, 1);
    assert.equal(ledgerBody.totalEntries, 1);
    assert.equal(ledgerBody.summary.usedCredits, 4);
    assert.equal(rpcBodies.length, 2);
    assert.deepEqual(rpcBodies.map((body) => body.p_limit), [1, 20]);
    assert.ok(rpcBodies.every((body) => body.p_tenant_id === tenantId && body.p_actor_id === userId));
    assert.equal(calls.some(({ url }) => url.pathname.endsWith('/settings')), false);
    assert.equal(calls.some(({ url }) => url.hostname === 'legacy-api.example.test' || url.hostname.includes('onrender.com')), false);
  } finally { globalThis.fetch = originalFetch; }
});


test('routes Worker-native trial lifecycle through tenant-scoped RPC without Cashfree credentials or Render proxy', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const token = 'billing-session-token-abcdefghijklmnopqrstuvwxyz';
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const calls = [];
  let trialPayload;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: tokenHash, expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/workspace_stores') {
      assert.equal(url.searchParams.get('tenant_id'), 'eq.' + tenantId);
      assert.equal(url.searchParams.get('store_key'), 'eq.users');
      return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', isOwner: true, active: true }] }]);
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/rpc/recruitos_subscription_start_trial') {
      trialPayload = JSON.parse(init.body);
      return Response.json({ ok: true, status: 'trialing' });
    }
    if (url.hostname === 'legacy-api.example.test' || url.hostname === 'recruitos-api.onrender.com') {
      throw new Error('billing must never fall through to Render');
    }
    throw new Error('unexpected Worker billing test request: ' + url.origin + url.pathname);
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': 'recruitos_session=' + token,
        'Idempotency-Key': 'trial-worker-20261128-01',
      },
      body: JSON.stringify({ action: 'start_trial', planVersionId: '123e4567-e89b-42d3-a456-426614174001' }),
    }), {
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
      RECRUITOS_TENANT_ID: tenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, 'trialing');
    assert.equal(trialPayload.p_tenant_id, tenantId);
    assert.equal(trialPayload.p_actor_id, userId);
    assert.equal(trialPayload.p_idempotency_key, 'trial-worker-20261128-01');
    assert.equal(calls.some(({ url }) => url.hostname.includes('onrender.com') || url.hostname === 'legacy-api.example.test'), false);
    assert.equal(calls.filter(({ url }) => url.pathname.endsWith('/recruitos_subscription_start_trial')).length, 1);
  } finally { globalThis.fetch = originalFetch; }
});

test('Cashfree webhook resolves its tenant from the signed durable order without a default tenant binding', async () => {
  const originalFetch = globalThis.fetch;
  const rawBody = JSON.stringify({
    type: 'PAYMENT_SUCCESS',
    data: {
      order: { order_id: 'rco_123e4567-e89b-42d3-a456-426614174002', cf_order_id: 'cf-778899', order_currency: 'INR' },
      payment: { cf_payment_id: '98765', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' },
    },
  });
  const timestamp = '1795820000';
  const signature = createHmac('sha256', 'test-cashfree-secret').update(timestamp + rawBody).digest('base64');
  const calls = [];
  let appliedPayload;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.origin === 'https://sandbox.cashfree.com' && url.pathname === '/pg/orders/rco_123e4567-e89b-42d3-a456-426614174002') {
      return Response.json({ order_id: 'rco_123e4567-e89b-42d3-a456-426614174002', cf_order_id: 'cf-778899', order_amount: 1769, order_currency: 'INR', order_status: 'PAID' });
    }
    if (url.origin === 'https://sandbox.cashfree.com' && url.pathname === '/pg/orders/rco_123e4567-e89b-42d3-a456-426614174002/payments') {
      return Response.json([{ cf_payment_id: '98765', order_id: 'rco_123e4567-e89b-42d3-a456-426614174002', cf_order_id: 'cf-778899', payment_amount: 1769, payment_currency: 'INR', payment_status: 'SUCCESS' }]);
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/rpc/recruitos_cashfree_resolve_webhook_order') {
      assert.deepEqual(JSON.parse(init.body), { p_order_id: 'rco_123e4567-e89b-42d3-a456-426614174002' });
      return Response.json({ found: true, tenantId: '123e4567-e89b-42d3-a456-426614174000', orderId: 'rco_123e4567-e89b-42d3-a456-426614174002', amountPaise: 176900, currency: 'INR', providerOrderId: 'cf-778899', status: 'provider_created' });
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/rpc/recruitos_cashfree_apply_payment_event') {
      appliedPayload = JSON.parse(init.body);
      return Response.json({ ok: true, duplicate: false, outcome: 'applied' });
    }
    if (url.hostname === 'recruitos-api.onrender.com' || url.hostname === 'legacy-api.example.test') {
      throw new Error('Cashfree webhook must never proxy to Render');
    }
    throw new Error('unexpected webhook test request: ' + url.origin + url.pathname);
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/cashfree/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-webhook-signature': signature,
        'x-webhook-timestamp': timestamp,
      },
      body: rawBody,
    }), {
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      CASHFREE_ENV: 'sandbox',
      CASHFREE_CLIENT_ID: 'test-cashfree-client',
      CASHFREE_CLIENT_SECRET: 'test-cashfree-secret',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).ok, true);
    assert.equal(appliedPayload.p_tenant_id, '123e4567-e89b-42d3-a456-426614174000');
    assert.equal(appliedPayload.p_amount_paise, 176900);
    assert.equal(calls.some(({ url }) => url.hostname.includes('onrender.com') || url.hostname === 'legacy-api.example.test'), false);
    assert.equal(calls.some(({ url }) => url.hostname === 'sandbox.cashfree.com'), true);
  } finally { globalThis.fetch = originalFetch; }
});

test('sensitive billing mutations fail closed instead of falling through to Render while Worker flags are disabled', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    calls.push(new URL(input));
    return Response.json({ ok: true });
  };
  try {
    const cases = [
      { path: '/api/billing/subscription', method: 'POST', env: { RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218' } },
      { path: '/api/billing/cashfree/webhook', method: 'POST', env: {} },
      { path: '/api/billing/ai-credits/refund', method: 'POST', env: { RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218' } },
    ];
    for (const item of cases) {
      const response = await worker.fetch(new Request('https://' + productionHost + item.path, {
        method: item.method, headers: { 'Content-Type': 'application/json' }, body: '{}',
      }), {
        ...item.env,
        RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      });
      assert.equal(response.status, 503, item.path);
      assert.equal((await response.json()).code, 'WORKER_BILLING_ROUTE_DISABLED', item.path);
    }
    assert.equal(calls.length, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('Cashfree webhook rejects tenant-selector headers and Preview hosts before any upstream call', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('must not call any upstream'); };
  try {
    const headerOverride = await worker.fetch(new Request('https://' + productionHost + '/api/billing/cashfree/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-recruitos-tenant-id': '123e4567-e89b-42d3-a456-426614174000' }, body: '{}',
    }), {});
    assert.equal(headerOverride.status, 400);
    assert.equal((await headerOverride.json()).code, 'TENANT_SELECTOR_NOT_ALLOWED');

    const preview = await worker.fetch(new Request('https://' + previewHost + '/api/billing/cashfree/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    }), {});
    assert.equal(preview.status, 503);
    assert.equal((await preview.json()).code, 'CASHFREE_WEBHOOK_PREVIEW_DISABLED');
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('checkout remains fail-closed before order-intent creation when Cashfree sandbox bindings are absent', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const token = 'checkout-session-token-abcdefghijklmnopqrstuvwxyz';
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    calls.push({ url, init });
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ tenant_id: tenantId, user_id: userId, token_hash: tokenHash, expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/workspace_stores') {
      return Response.json([{ tenant_id: tenantId, store_key: 'users', payload: [{ id: userId, isOwner: true, active: true }] }]);
    }
    if (url.hostname === 'recruitos-staging.supabase.co' && url.pathname === '/rest/v1/rpc/recruitos_cashfree_create_order_intent') {
      throw new Error('order intent must not be created before sandbox readiness');
    }
    if (url.hostname === 'legacy-api.example.test' || url.hostname === 'recruitos-api.onrender.com') {
      throw new Error('checkout must never fall through to Render');
    }
    throw new Error('unexpected checkout request: ' + url.pathname);
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/billing/subscription', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cookie': 'recruitos_session=' + token,
        'Idempotency-Key': 'checkout-worker-20261128-01',
      },
      body: JSON.stringify({
        action: 'checkout',
        planVersionId: '123e4567-e89b-42d3-a456-426614174001',
        billingInterval: 'monthly',
        customerPhone: '9876543210',
      }),
    }), {
      RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED: 'true',
      RECRUITOS_TENANT_ID: tenantId,
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'CASHFREE_SANDBOX_NOT_CONFIGURED');
    assert.equal(calls.some(({ url }) => url.pathname.endsWith('/recruitos_cashfree_create_order_intent')), false);
    assert.equal(calls.some(({ url }) => url.hostname === 'legacy-api.example.test' || url.hostname.includes('onrender.com')), false);
  } finally { globalThis.fetch = originalFetch; }
});


test('unregistered AI and billing endpoints never fall through to the legacy Render API', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    calls.push(new URL(input));
    return Response.json({ ok: true });
  };
  try {
    const cases = [
      { path: '/api/ai/generate', method: 'POST', body: '{}' },
      { path: '/api/ai/extract-resume', method: 'POST', body: '{}' },
      { path: '/api/ai/models', method: 'GET' },
      { path: '/api/ai/usage', method: 'GET' },
      { path: '/api/billing/entitlements', method: 'GET' },
      { path: '/api/billing/ai-ledger', method: 'GET' },
      { path: '/api/billing/ai-ledger', method: 'POST', body: '{}' },
    ];
    for (const item of cases) {
      const response = await worker.fetch(new Request('https://' + productionHost + item.path, {
        method: item.method,
        ...(item.body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: item.body }),
      }), { RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test' });
      assert.equal(response.status, 503, item.path + ' ' + item.method);
      assert.equal((await response.json()).code, 'WORKER_AI_BILLING_ROUTE_DISABLED', item.path);
    }
    assert.equal(calls.length, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled Gemini route with missing Worker secret fails before provider or Render calls', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('must not fetch without Gemini secret'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task: 'jd', prompt: 'Draft a role.' }),
    }), {
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.equal(result.code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
    assert.deepEqual(result.missingBindings, ['GEMINI_API_KEY']);
    assert.equal(calls, 0);
    assert.equal(JSON.stringify(result).includes('server-only-test-secret'), false);
  } finally { globalThis.fetch = originalFetch; }
});


test('enabled Gemini model discovery fails closed before any upstream call when the Worker secret is absent', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input) => {
    calls.push(new URL(input));
    throw new Error('model discovery must not probe a provider or Render without the secret');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/models', {
      method: 'GET',
      headers: { Cookie: 'recruitos_session=not-used-before-config-validation' },
    }), {
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-secret',
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
    });
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.equal(result.code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
    assert.deepEqual(result.missingBindings, ['GEMINI_API_KEY']);
    assert.equal(JSON.stringify(result).includes('server-only-test-secret'), false);
    assert.equal(calls.length, 0);
  } finally { globalThis.fetch = originalFetch; }
});


test('keeps AI consent management in the Worker and fails closed when its separate flag is disabled', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalled = false;
  globalThis.fetch = async () => { upstreamCalled = true; return Response.json({ unexpected: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://' + productionHost },
      body: JSON.stringify({ action: 'grant' }),
    }), {
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'AI_CONSENT_ROUTES_DISABLED');
    assert.equal(upstreamCalled, false);
  } finally { globalThis.fetch = originalFetch; }
});
