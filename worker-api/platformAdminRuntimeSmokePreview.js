import { createPlatformAdminRepository, handlePlatformAdminRoute } from './platformAdminRoutes.js';

const tenantA = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const tenantB = '2d2aa51c-c29c-4602-8d2c-60a19c482219';
const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const token = 'runtime-smoke-session-token';
const actor = { id: userId, email: 'admin@example.invalid', active: true };

function request(path, method = 'GET', body = undefined, headers = {}) {
  return new Request('https://recruitos-runtime-smoke.invalid' + path, {
    method,
    headers: {
      Cookie: 'recruitos_session=' + token,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

function createHarness({ admin = true, member = true, rpcCode = null } = {}) {
  const calls = [];
  const audits = [];
  return {
    calls,
    audits,
    sessions: {
      async get() { return { userId, expiresAt: Date.now() + 60_000 }; },
      async revoke(value) { calls.push(['revoke', value]); },
    },
    stores: {
      async readStore(key) { return key === 'users' ? [actor] : null; },
    },
    platformAdmin: {
      tenantId: tenantA,
      async isActiveMembership() { return member; },
      async isActiveAdmin() { return admin; },
      async listWorkspaces() { calls.push(['list']); return []; },
      async getWorkspaceDetails(id) { calls.push(['details', id]); return { id }; },
      async getWorkspaceControls(id) { calls.push(['controls', id]); return { tenant_id: id, status: 'active' }; },
      async listWorkspaceAudit(id) { calls.push(['audit', id]); return []; },
      async updateWorkspaceControls(id, email, update, key) {
        calls.push(['update', id, email, update, key]);
        return rpcCode
          ? { ok: false, code: rpcCode }
          : { ok: true, controls: { tenant_id: id, status: update.status || 'active', feature_overrides: update.featureOverrides || {}, reason: update.reason }, replayed: false };
      },
      async writeAudit(event) { audits.push(event); },
    },
  };
}

function expect(value, message) {
  if (!value) throw new Error(message);
}

async function runSmoke() {
  const cases = [];
  async function check(name, fn) {
    try {
      await fn();
      cases.push({ name, passed: true });
    } catch (error) {
      cases.push({ name, passed: false, error: String(error?.message || error) });
    }
  }

  const controlsPath = '/api/platform-admin/workspaces/' + tenantB + '/controls';
  const payload = {
    status: 'suspended',
    featureOverrides: { reports: 'limited', ats: false },
    reason: 'Runtime smoke verification',
  };

  await check('non-admin details denied before target read', async () => {
    const h = createHarness({ admin: false });
    const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantB + '/details'), { ...h, currentTenantId: tenantA });
    expect(response.status === 403, 'expected 403');
    expect(!h.calls.some((call) => call[0] === 'details'), 'target details read before admin authorization');
  });

  await check('non-admin controls denied before mutation RPC', async () => {
    const h = createHarness({ admin: false });
    const response = await handlePlatformAdminRoute(request(controlsPath, 'PATCH', payload, { 'Idempotency-Key': 'runtime-smoke-key-0001' }), { ...h, currentTenantId: tenantA });
    expect(response.status === 403, 'expected 403');
    expect(!h.calls.some((call) => call[0] === 'update'), 'non-admin reached mutation RPC');
  });

  await check('non-admin audit denied before target read', async () => {
    const h = createHarness({ admin: false });
    const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantB + '/audit'), { ...h, currentTenantId: tenantA });
    expect(response.status === 403, 'expected 403');
    expect(!h.calls.some((call) => call[0] === 'audit'), 'non-admin reached target audit');
  });

  await check('inactive membership revokes durable session', async () => {
    const h = createHarness({ member: false });
    const response = await handlePlatformAdminRoute(request('/api/platform-admin/status'), { ...h, currentTenantId: tenantA });
    expect(response.status === 401, 'expected 401');
    expect(h.calls.some((call) => call[0] === 'revoke'), 'session was not revoked');
  });

  await check('request tenant mismatch fails closed', async () => {
    const h = createHarness();
    const response = await handlePlatformAdminRoute(request('/api/platform-admin/status'), { ...h, currentTenantId: tenantB });
    expect(response.status === 503, 'expected 503');
  });

  await check('missing idempotency key rejected before mutation', async () => {
    const h = createHarness();
    const response = await handlePlatformAdminRoute(request(controlsPath, 'PATCH', payload), { ...h, currentTenantId: tenantA });
    expect(response.status === 400, 'expected 400');
    expect(!h.calls.some((call) => call[0] === 'update'), 'mutation attempted without key');
  });

  await check('invalid feature override rejected before mutation', async () => {
    const h = createHarness();
    const response = await handlePlatformAdminRoute(
      request(controlsPath, 'PATCH', { featureOverrides: { arbitrary: true }, reason: 'Runtime smoke verification' }, { 'Idempotency-Key': 'runtime-smoke-key-0002' }),
      { ...h, currentTenantId: tenantA },
    );
    expect(response.status === 400, 'expected 400');
    expect(!h.calls.some((call) => call[0] === 'update'), 'invalid feature reached mutation');
  });

  await check('valid controls change delegates once to atomic RPC', async () => {
    const h = createHarness();
    const response = await handlePlatformAdminRoute(request(controlsPath, 'PATCH', payload, { 'Idempotency-Key': 'runtime-smoke-key-0003' }), { ...h, currentTenantId: tenantA });
    const body = await response.json();
    expect(response.status === 200 && body.ok === true, 'expected successful mutation');
    expect(body.controls.tenant_id === tenantB, 'target tenant mismatch');
    expect(h.calls.filter((call) => call[0] === 'update').length === 1, 'expected one RPC call');
    expect(h.audits.length === 0, 'Worker wrote a second audit outside atomic RPC');
  });

  await check('idempotency conflict maps to HTTP 409', async () => {
    const h = createHarness({ rpcCode: 'IDEMPOTENCY_KEY_REUSED' });
    const response = await handlePlatformAdminRoute(request(controlsPath, 'PATCH', payload, { 'Idempotency-Key': 'runtime-smoke-key-0004' }), { ...h, currentTenantId: tenantA });
    expect(response.status === 409, 'expected 409');
  });

  await check('cross-origin mutation rejected', async () => {
    const h = createHarness();
    const response = await handlePlatformAdminRoute(request(controlsPath, 'PATCH', payload, { Origin: 'https://attacker.invalid', 'Idempotency-Key': 'runtime-smoke-key-0005' }), { ...h, currentTenantId: tenantA });
    expect(response.status === 403, 'expected 403');
    expect(!h.calls.some((call) => call[0] === 'update'), 'cross-origin mutation reached RPC');
  });

  await check('oversized streamed body cancelled', async () => {
    const h = createHarness();
    let cancelled = false;
    const syntheticRequest = {
      url: 'https://recruitos-runtime-smoke.invalid' + controlsPath,
      method: 'PATCH',
      headers: new Headers({ Cookie: 'recruitos_session=' + token, 'Idempotency-Key': 'runtime-smoke-key-0006' }),
      body: {
        getReader() {
          return {
            async read() { return { done: false, value: new Uint8Array(16_385) }; },
            async cancel() { cancelled = true; },
          };
        },
      },
    };
    const response = await handlePlatformAdminRoute(syntheticRequest, { ...h, currentTenantId: tenantA });
    expect(response.status === 413, 'expected 413');
    expect(cancelled, 'oversized stream was not cancelled');
    expect(!h.calls.some((call) => call[0] === 'update'), 'oversized body reached RPC');
  });

  await check('repository membership query is pinned to request tenant', async () => {
    let targetUrl;
    const repository = createPlatformAdminRepository({
      supabaseUrl: 'https://recruitos-staging.supabase.co',
      serviceRoleKey: 'preview-placeholder',
      tenantId: tenantA,
      fetchImpl: async (url) => {
        targetUrl = new URL(url);
        return Response.json([{ tenant_id: tenantA, user_id: userId, status: 'active' }]);
      },
    });
    expect(await repository.isActiveMembership(userId), 'membership should be active');
    expect(targetUrl.searchParams.get('tenant_id') === 'eq.' + tenantA, 'membership query escaped tenant');
    expect(targetUrl.searchParams.get('user_id') === 'eq.' + userId, 'membership user filter missing');
  });

  await check('repository sends SHA-256 idempotency RPC with target tenant', async () => {
    let rpc;
    const repository = createPlatformAdminRepository({
      supabaseUrl: 'https://recruitos-staging.supabase.co',
      serviceRoleKey: 'preview-placeholder',
      tenantId: tenantA,
      cryptoImpl: globalThis.crypto,
      fetchImpl: async (url, init) => {
        expect(new URL(url).pathname === '/rest/v1/rpc/recruitos_update_platform_workspace_controls', 'wrong RPC');
        rpc = JSON.parse(init.body);
        return Response.json({ ok: true, controls: { tenant_id: tenantB, status: 'suspended' }, replayed: true });
      },
    });
    const result = await repository.updateWorkspaceControls(tenantB, actor.email, { status: 'suspended', reason: 'Runtime smoke verification' }, 'runtime-smoke-key-0007');
    expect(result.ok && result.replayed, 'expected replay result');
    expect(rpc.p_tenant_id === tenantB, 'RPC target tenant mismatch');
    expect(/^[a-f0-9]{64}$/.test(rpc.p_request_hash), 'invalid request hash');
  });

  await check('repository rejects cross-tenant RPC response', async () => {
    const repository = createPlatformAdminRepository({
      supabaseUrl: 'https://recruitos-staging.supabase.co',
      serviceRoleKey: 'preview-placeholder',
      tenantId: tenantA,
      cryptoImpl: globalThis.crypto,
      fetchImpl: async () => Response.json({ ok: true, controls: { tenant_id: tenantA, status: 'active' }, replayed: false }),
    });
    let rejected = false;
    try {
      await repository.updateWorkspaceControls(tenantB, actor.email, { status: 'active', reason: 'Restore workspace access' }, 'runtime-smoke-key-0008');
    } catch (error) {
      rejected = /unexpected tenant or row/i.test(String(error));
    }
    expect(rejected, 'cross-tenant RPC response was accepted');
  });

  const passed = cases.filter((item) => item.passed).length;
  const report = { suite: 'RecruitOS Platform Admin Worker runtime smoke', runtime: 'cloudflare-workers', passed, total: cases.length, cases, timestamp: new Date().toISOString() };
  console.log('RECRUITOS_PLATFORM_ADMIN_RUNTIME_SMOKE ' + JSON.stringify(report));
  return report;
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/__smoke' || request.method !== 'GET') return Response.json({ error: 'Not found.' }, { status: 404 });
    const report = await runSmoke();
    return Response.json(report, { status: report.passed === report.total ? 200 : 500, headers: { 'Cache-Control': 'no-store' } });
  },
  async scheduled() {
    const report = await runSmoke();
    if (report.passed !== report.total) throw new Error('Platform Admin Worker runtime smoke failed: ' + report.passed + '/' + report.total);
  },
};
