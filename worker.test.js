import test from 'node:test'
import assert from 'node:assert/strict'
import worker from './worker.js'
import { readFile } from 'node:fs/promises'

const productionHost = 'recruitos.recruitos-app.workers.dev'
const previewHost = 'pr-123.recruitos.recruitos-app.workers.dev'

function tenantQueryValue(target, key) {
  return String(target.searchParams.get(key) || '').replace(/^eq\./, '')
}

test('never proxies API requests to a legacy backend', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalled = false;
  globalThis.fetch = async () => { upstreamCalled = true; throw new Error('unexpected upstream request'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/unmigrated-route'), {
      RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 501);
    assert.deepEqual(await response.json(), {
      error: 'This API endpoint has not been migrated to the Cloudflare Worker yet.',
      code: 'CLOUDFLARE_ROUTE_NOT_IMPLEMENTED',
    });
    assert.equal(upstreamCalled, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('does not restore a legacy API proxy when the deprecated fallback flag is false', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    return Response.json({ legacy: true });
  };
  try {
    for (const flag of [undefined, 'false', 'true']) {
      const env = {
        RECRUITOS_API_ORIGIN: 'https://recruitos-api.onrender.com',
        ASSETS: { fetch: () => Response.error() },
      };
      if (flag !== undefined) env.RECRUITOS_DISABLE_LEGACY_API_FALLBACK = flag;
      const response = await worker.fetch(
        new Request('https://' + productionHost + '/api/legacy-only-route'),
        env,
      );
      assert.equal(response.status, 501);
      assert.equal((await response.json()).code, 'CLOUDFLARE_ROUTE_NOT_IMPLEMENTED');
    }
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('serves non-API assets through the Cloudflare assets binding', async () => {
  const request = new Request('https://' + productionHost + '/')
  const expected = new Response('frontend asset', { status: 200 })
  const response = await worker.fetch(request, { ASSETS: { fetch: async (actual) => { assert.equal(actual.url, request.url); return expected } } })
  assert.equal(response, expected)
})

test('exposes only non-secret Preview runtime readiness diagnostics', async () => {
  const response = await worker.fetch(new Request('https://' + previewHost + '/api/edge-config-health'), {
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    SUPABASE_URL: 'https://recruitos-test.supabase.co',
    SUPABASE_SECRET_KEY: 'server-only-test-key',
    RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_TEAM_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED: 'true',
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false',
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    runtime: 'cloudflare-workers',
    isPreview: true,
    tenantConfigured: true,
    tenantSource: 'preview',
    supabaseUrlConfigured: true,
    supabaseSecretConfigured: true,
    authRoutesEnabled: true,
    workspaceRoutesEnabled: true,
    teamRoutesEnabled: true,
    settingsRoutesEnabled: true,
    legacyFallbackDisabled: true,
  });
});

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
    if (target.pathname === '/rest/v1/workspace_stores') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [] }])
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
      return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }])
    }
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key')
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }])
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }])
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


test('fails closed when Preview auth is enabled without an isolated Supabase endpoint', async () => {
  let assetsCalled = false;
  const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), {
    RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    SUPABASE_SECRET_KEY: 'server-only-test-key',
    ASSETS: { fetch: async () => { assetsCalled = true; return new Response('fallback'); } },
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: 'RecruitOS authentication service is not configured for this environment.',
    code: 'WORKER_AUTH_CONFIGURATION_INCOMPLETE',
  });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(assetsCalled, false);
});

test('routes preview authentication to its isolated Cloudflare Supabase tenant', async () => {
  const originalFetch = globalThis.fetch;
  const requested = [];
  const previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  globalThis.fetch = async (url) => {
    const target = new URL(url);
    requested.push(target);
    if (target.pathname === '/rest/v1/workspace_stores') return Response.json([]);
    throw new Error('unexpected Supabase route');
  };
  try {
    const response = await worker.fetch(new Request('https://' + previewHost + '/api/auth/setup-status'), {
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { setupRequired: true });
    assert.equal(requested.length, 1);
    assert.equal(requested[0].searchParams.get('tenant_id'), 'eq.' + previewTenantId);
  } finally { globalThis.fetch = originalFetch; }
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
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [] }]);
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.audit-events') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [] }]);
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
    calls.push({ target, init });
    if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }]);
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Candidates'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.documents') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: 'cv-1', title: 'CV', type: 'Candidate CV' }] }]);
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
    if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }]);
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: userId, name: 'Owner', roleId: 'owner', isOwner: true, active: true }] }]);
      if (key === 'eq.roles') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: 'owner', name: 'Agency Owner', modules: ['Candidates'], canEdit: true, canManageTeam: true }] }]);
      if (key === 'eq.workspace') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: { clients: [{ id: 'client-1' }], candidates: [{ id: 'candidate-1' }] } }]);
      if (key === 'eq.settings') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: {} }]);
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


test.skip('bridges a validated durable Worker session to legacy AI routes using a short-lived signed assertion', async () => {
  const originalFetch = globalThis.fetch;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const token = 'a'.repeat(43);
  const secret = 'shared-proxy-auth-secret-with-at-least-32-bytes';
  let upstream;
  globalThis.fetch = async (url, init) => {
    const target = new URL(url instanceof Request ? url.url : url);
    if (target.hostname === 'recruitos-test.supabase.co') {
      if (target.pathname === '/rest/v1/recruitos_sessions') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }]);
      if (target.pathname === '/rest/v1/workspace_stores') {
        const key = target.searchParams.get('store_key');
        if (key === 'eq.users') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: userId, name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true }] }]);
        if (key === 'eq.roles') return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{ id: 'owner', name: 'Agency Owner', modules: ['AI Assistant'], canEdit: true, canManageTeam: true }] }]);
      }
      throw new Error('unexpected Supabase route: ' + target.pathname);
    }
    upstream = url instanceof Request ? url : new Request(url, init);
    return Response.json({ content: 'generated by legacy AI' });
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate?task=cv', {
      method: 'POST',
      headers: { Cookie: 'recruitos_session=' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'local-model', task: 'cv', prompt: 'Summarize this CV' }),
    }), {
      RECRUITOS_WORKER_PROXY_AUTH_BRIDGE_ENABLED: 'true',
      RECRUITOS_WORKER_PROXY_AUTH_SECRET: secret,
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: tenantId,
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    assert.equal(upstream.url, 'https://recruitos-api.onrender.com/api/ai/generate?task=cv');
    assert.ok(upstream.headers.get('x-recruitos-worker-auth'));
    assert.equal(upstream.headers.get('cookie'), null);
    assert.deepEqual(await response.json(), { content: 'generated by legacy AI' });
  } finally { globalThis.fetch = originalFetch; }
});

test.skip('strips any client-supplied Worker identity assertion before proxying', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (request) => { captured = request; return Response.json({ ok: true }); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/models', {
      headers: { 'X-RecruitOS-Worker-Auth': 'attacker-forged-assertion' },
    }), { ASSETS: { fetch: () => Response.error() } });
    assert.equal(response.status, 200);
    assert.equal(captured.headers.get('x-recruitos-worker-auth'), null);
  } finally { globalThis.fetch = originalFetch; }
});


test.skip('falls back to legacy cookie auth if the Worker session bridge cannot reach Supabase', async () => {
  const originalFetch = globalThis.fetch;
  const token = 'legacy-session-token-12345678901234567890';
  let upstream;
  globalThis.fetch = async (url, init) => {
    const target = new URL(url instanceof Request ? url.url : url);
    if (target.hostname === 'recruitos-test.supabase.co') throw new Error('Supabase unavailable');
    upstream = url instanceof Request ? url : new Request(url, init);
    return Response.json({ user: { id: 'legacy-user' } });
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/ai/models', {
      headers: { Cookie: 'recruitos_session=' + token },
    }), {
      RECRUITOS_WORKER_PROXY_AUTH_BRIDGE_ENABLED: 'true',
      RECRUITOS_WORKER_PROXY_AUTH_SECRET: 'shared-proxy-auth-secret-with-at-least-32-bytes',
      SUPABASE_URL: 'https://recruitos-test.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    assert.equal(upstream.headers.get('cookie'), 'recruitos_session=' + token);
    assert.equal(upstream.headers.get('x-recruitos-worker-auth'), null);
  } finally { globalThis.fetch = originalFetch; }
});

test('serves native API health without contacting Render', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/health'), {});
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok', service: 'recruitos-edge-api', runtime: 'cloudflare-workers' });
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('returns a clear Cloudflare-native response for API routes not yet implemented', async () => {
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error('must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/unimplemented'), {
      RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'CLOUDFLARE_ROUTE_NOT_IMPLEMENTED');
    assert.equal(called, false);
  } finally { globalThis.fetch = originalFetch; }
});

test('retires legacy server-side AI inference endpoints', async () => {
  const models = await worker.fetch(new Request('https://' + productionHost + '/api/ai/models'), {});
  const generate = await worker.fetch(new Request('https://' + productionHost + '/api/ai/generate', { method: 'POST', body: '{}' }), {});
  assert.equal(models.status, 410);
  assert.equal(generate.status, 410);
  assert.equal((await models.json()).code, 'LOCAL_AI_ONLY');
  assert.equal((await generate.json()).code, 'LOCAL_AI_ONLY');
});


test('blocks Preview API access when the Preview tenant reuses the production tenant', async () => {
  const originalFetch = globalThis.fetch;
  let supabaseCalled = false;
  const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const sharedEnv = {
    RECRUITOS_PREVIEW_TENANT_ID: tenantId.toUpperCase(),
    RECRUITOS_TENANT_ID: tenantId,
    SUPABASE_URL: 'https://recruitos-test.supabase.co',
    SUPABASE_SECRET_KEY: 'server-only-test-key',
    RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
    ASSETS: { fetch: () => Response.error() },
  };
  globalThis.fetch = async () => {
    supabaseCalled = true;
    throw new Error('Preview tenant collision must not contact Supabase.');
  };
  try {
    const diagnostics = await worker.fetch(
      new Request('https://' + previewHost + '/api/edge-config-health'),
      sharedEnv,
    );
    assert.equal(diagnostics.status, 200);
    const diagnosticBody = await diagnostics.json();
    assert.equal(diagnosticBody.tenantConfigured, false);
    assert.equal(diagnosticBody.tenantSource, 'production-tenant-collision');
    assert.equal(diagnosticBody.legacyFallbackDisabled, true);

    const health = await worker.fetch(
      new Request('https://' + previewHost + '/api/health'),
      sharedEnv,
    );
    assert.equal(health.status, 200);

    const response = await worker.fetch(
      new Request('https://' + previewHost + '/api/auth/setup-status'),
      sharedEnv,
    );
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: 'Preview tenant configuration is missing, invalid, or not isolated from production.',
      code: 'PREVIEW_TENANT_NOT_ISOLATED',
    });
    assert.equal(supabaseCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('blocks Preview API access when either configured tenant UUID is missing or invalid', async () => {
  const originalFetch = globalThis.fetch;
  let supabaseCalled = false;
  const validPreviewId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const validProductionId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const cases = [
    { previewId: validPreviewId, productionId: '', source: 'missing-production-tenant' },
    { previewId: validPreviewId, productionId: 'not-a-uuid', source: 'invalid-production-tenant' },
    { previewId: '', productionId: validProductionId, source: 'missing-preview-tenant' },
    { previewId: 'not-a-uuid', productionId: validProductionId, source: 'invalid-preview-tenant' },
  ];
  globalThis.fetch = async () => {
    supabaseCalled = true;
    throw new Error('Invalid Preview tenant configuration must not contact Supabase.');
  };
  try {
    for (const entry of cases) {
      const env = {
        RECRUITOS_PREVIEW_TENANT_ID: entry.previewId,
        RECRUITOS_TENANT_ID: entry.productionId,
        SUPABASE_URL: 'https://recruitos-test.supabase.co',
        SUPABASE_SECRET_KEY: 'server-only-test-key',
        RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
        ASSETS: { fetch: () => Response.error() },
      };
      const diagnostics = await worker.fetch(
        new Request('https://' + previewHost + '/api/edge-config-health'),
        env,
      );
      assert.equal(diagnostics.status, 200);
      const diagnosticBody = await diagnostics.json();
      assert.equal(diagnosticBody.tenantConfigured, false);
      assert.equal(diagnosticBody.tenantSource, entry.source);

      const response = await worker.fetch(
        new Request('https://' + previewHost + '/api/auth/setup-status'),
        env,
      );
      assert.equal(response.status, 503);
      assert.equal((await response.json()).code, 'PREVIEW_TENANT_NOT_ISOLATED');
    }
    assert.equal(supabaseCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('keeps Wrangler Preview disconnected from production Supabase until isolated staging is configured', async () => {
  const configText = await readFile(new URL('./wrangler.jsonc', import.meta.url), 'utf8');
  const config = JSON.parse(configText);
  const preview = config.previews?.vars;
  const production = config.vars;
  assert.ok(preview && production);
  assert.equal(preview.SUPABASE_URL, '');
  assert.equal(preview.RECRUITOS_TENANT_ID, production.RECRUITOS_TENANT_ID);
  assert.notEqual(
    String(preview.RECRUITOS_PREVIEW_TENANT_ID || '').toLowerCase(),
    String(preview.RECRUITOS_TENANT_ID || '').toLowerCase(),
  );
  for (const key of [
    'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
    'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED',
    'RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED',
    'RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED',
    'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED',
    'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED',
    'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
    'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED',
    'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
    'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED',
    'RECRUITOS_WORKER_PROXY_AUTH_BRIDGE_ENABLED',
  ]) {
    assert.equal(preview[key], 'false', `Preview route flag ${key} must remain disabled`);
  }
});


test('fails closed with HTTP 503 when any enabled Worker route group lacks runtime bindings', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    throw new Error('An enabled route with incomplete configuration must not call upstream services.');
  };
  const cases = [
    { group: 'auth', path: '/api/auth/login', method: 'POST', flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED' },
    { group: 'documents', path: '/api/documents', method: 'GET', flag: 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED' },
    { group: 'backup', path: '/api/backup', method: 'GET', flag: 'RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED' },
    { group: 'ai-usage', path: '/api/ai/usage', method: 'POST', flag: 'RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED' },
    { group: 'platform-admin', path: '/api/platform-admin/workspaces', method: 'GET', flag: 'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED' },
    { group: 'workspace', path: '/api/workspace', method: 'GET', flag: 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED' },
    { group: 'team', path: '/api/roles', method: 'GET', flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED' },
    { group: 'settings', path: '/api/settings', method: 'GET', flag: 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED' },
    { group: 'cashfree', path: '/api/billing/cashfree/webhook', method: 'POST', flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED' },
    { group: 'billing-read', path: '/api/billing/entitlements', method: 'GET', flag: 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED' },
  ];
  try {
    for (const entry of cases) {
      const response = await worker.fetch(
        new Request('https://' + productionHost + entry.path, { method: entry.method }),
        {
          [entry.flag]: 'true',
          RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
          ASSETS: { fetch: async () => { assetCalls += 1; return new Response('unexpected asset fallback'); } },
        },
      );
      assert.equal(response.status, 503, entry.group);
      const body = await response.json();
      if (entry.group === 'auth') {
        assert.equal(body.code, 'WORKER_AUTH_CONFIGURATION_INCOMPLETE');
      } else {
        assert.equal(body.code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
        assert.equal(body.routeGroup, entry.group);
        assert.ok(body.missingBindings.includes('SUPABASE_URL'));
        assert.ok(body.missingBindings.includes('SUPABASE_SECRET_KEY'));
        assert.deepEqual(body.invalidBindings, []);
      }
    }
    assert.equal(upstreamCalls, 0);
    assert.equal(assetCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('binds every Worker session and store read to the validated request-selected tenant', async () => {
  const originalFetch = globalThis.fetch;
  const defaultTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const selectedTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const calls = [];

  globalThis.fetch = async (url) => {
    const target = new URL(url);
    calls.push(target);
    if (target.pathname === '/rest/v1/recruitos_sessions') {
      return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), user_id: userId, expires_at: '2099-01-01T00:00:00.000Z' }]);
    }
    if (target.pathname === '/rest/v1/workspace_stores') {
      const key = target.searchParams.get('store_key');
      if (key === 'eq.users') {
        return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{
          id: userId, name: 'Tenant B Owner', email: 'owner-b@example.test',
          roleId: 'owner', isOwner: true, active: true,
        }] }]);
      }
      if (key === 'eq.roles') {
        return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{
          id: 'owner', name: 'Agency Owner', modules: ['Dashboard'],
          canEdit: true, canManageTeam: true,
        }] }]);
      }
    }
    throw new Error('unexpected Supabase request');
  };

  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
      headers: {
        Cookie: 'recruitos_session=' + 'b'.repeat(43),
        'X-RecruitOS-Tenant-ID': selectedTenantId.toUpperCase(),
      },
    }), {
      RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: defaultTenantId,
      ASSETS: { fetch: () => Response.error() },
    });

    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.id, userId);
    assert.equal(calls.length, 3);
    assert.ok(calls.every((target) => target.searchParams.get('tenant_id') === 'eq.' + selectedTenantId));
    assert.ok(calls.every((target) => target.searchParams.get('tenant_id') !== 'eq.' + defaultTenantId));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects an invalid request tenant before any Supabase or asset access', async () => {
  const originalFetch = globalThis.fetch;
  let databaseCalls = 0;
  let assetCalls = 0;
  globalThis.fetch = async () => {
    databaseCalls += 1;
    throw new Error('database must not be called');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/setup-status', {
      headers: { 'X-RecruitOS-Tenant-ID': 'not-a-tenant-id' },
    }), {
      RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: async () => { assetCalls += 1; return new Response('asset'); } },
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_TENANT_SELECTOR');
    assert.equal(databaseCalls, 0);
    assert.equal(assetCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('rejects request tenant overrides on Platform Admin before constructing repositories', async () => {
  const originalFetch = globalThis.fetch;
  let databaseCalls = 0;
  globalThis.fetch = async () => {
    databaseCalls += 1;
    throw new Error('database must not be called');
  };
  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/platform-admin/workspaces', {
      headers: { 'X-RecruitOS-Tenant-ID': '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43' },
    }), {
      RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
      RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'TENANT_SELECTOR_NOT_ALLOWED');
    assert.equal(databaseCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('does not replay a default-tenant session into a different request-selected tenant', async () => {
  const originalFetch = globalThis.fetch;
  const defaultTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const selectedTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const calls = [];

  globalThis.fetch = async (url) => {
    const target = new URL(url);
    calls.push(target);
    if (target.pathname === '/rest/v1/workspace_stores') {
      assert.equal(target.searchParams.get('tenant_id'), 'eq.' + selectedTenantId);
      if (target.searchParams.get('store_key') === 'eq.users') {
        return Response.json([{ tenant_id: tenantQueryValue(target, 'tenant_id'), store_key: tenantQueryValue(target, 'store_key'), payload: [{
          id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
          name: 'Tenant B User', email: 'user-b@example.test', active: true,
        }] }]);
      }
    }
    if (target.pathname === '/rest/v1/recruitos_sessions') {
      // The same raw token exists only in tenant A; the tenant-B composite lookup
      // must return no row rather than searching globally by token digest.
      assert.equal(target.searchParams.get('tenant_id'), 'eq.' + selectedTenantId);
      return Response.json([]);
    }
    throw new Error('unexpected Supabase request');
  };

  try {
    const response = await worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
      headers: {
        Cookie: 'recruitos_session=' + 'c'.repeat(43),
        'X-RecruitOS-Tenant-ID': selectedTenantId,
      },
    }), {
      RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED: 'true',
      RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'server-only-test-key',
      RECRUITOS_TENANT_ID: defaultTenantId,
      ASSETS: { fetch: () => Response.error() },
    });

    assert.equal(response.status, 401);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((target) => target.searchParams.get('tenant_id') === 'eq.' + selectedTenantId));
    assert.equal(calls.some((target) => target.searchParams.get('store_key') === 'eq.roles'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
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
    // Yield once so both Worker requests interleave through the shared fetch mock.
    await Promise.resolve();

    if (target.pathname === '/rest/v1/recruitos_sessions') {
      const userId = tenantId === tenantA ? userA : tenantId === tenantB ? userB : null;
      return Response.json(userId ? [{
        tenant_id: tenantId,
        user_id: userId,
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
          payload: [{
            id: 'owner',
            name: 'Agency Owner',
            modules: ['Dashboard'],
            canEdit: true,
            canManageTeam: true,
          }],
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
        headers: {
          Cookie: 'recruitos_session=' + 'a'.repeat(43),
          'X-RecruitOS-Tenant-ID': tenantA.toUpperCase(),
        },
      }), env),
      worker.fetch(new Request('https://' + productionHost + '/api/auth/session', {
        headers: {
          Cookie: 'recruitos_session=' + 'b'.repeat(43),
          'X-RecruitOS-Tenant-ID': tenantB.toUpperCase(),
        },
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
    assert.deepEqual(
      calls.filter((call) => call.target.pathname === '/rest/v1/workspace_stores')
        .map((call) => call.target.searchParams.get('store_key'))
        .sort(),
      ['eq.roles', 'eq.roles', 'eq.users', 'eq.users'],
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test('scopes failed Worker login throttles by the request-selected tenant', async () => {
  const originalFetch = globalThis.fetch;
  const tenantA = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
  const tenantB = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
  const defaultTenantId = '4c3a2b1d-8e7f-4a6b-9c0d-123456789abc';
  const sourceIp = '198.51.100.77';
  const calls = [];

  globalThis.fetch = async (url) => {
    const target = new URL(url);
    const tenantId = tenantQueryValue(target, 'tenant_id');
    const storeKey = tenantQueryValue(target, 'store_key');
    calls.push({ tenantId, storeKey });
    if (target.pathname === '/rest/v1/workspace_stores') {
      return Response.json([{ tenant_id: tenantId, store_key: storeKey, payload: [] }]);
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
  const attempt = (tenantId) => worker.fetch(new Request('https://' + productionHost + '/api/auth/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'CF-Connecting-IP': sourceIp,
      'X-RecruitOS-Tenant-ID': tenantId,
    },
    body: JSON.stringify({ email: 'missing@example.test', password: 'wrong-password' }),
  }), env);

  try {
    for (let i = 0; i < 8; i++) assert.equal((await attempt(tenantA)).status, 401);
    assert.equal((await attempt(tenantA)).status, 429);
    // The same IP has an independent budget for tenant B.
    for (let i = 0; i < 8; i++) assert.equal((await attempt(tenantB.toUpperCase())).status, 401);
    assert.equal((await attempt(tenantB)).status, 429);
    assert.equal((await attempt(tenantA)).status, 429);

    assert.equal(calls.length, 32);
    assert.equal(calls.filter((call) => call.tenantId === tenantA).length, 16);
    assert.equal(calls.filter((call) => call.tenantId === tenantB).length, 16);
    assert.ok(calls.every((call) => call.tenantId === tenantA || call.tenantId === tenantB));
    assert.ok(calls.every((call) => call.storeKey === 'users' || call.storeKey === 'roles'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
