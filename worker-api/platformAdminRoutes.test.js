import test from 'node:test';
import { webcrypto } from 'node:crypto';
import assert from 'node:assert/strict';
import {
  createPlatformAdminRepository,
  handlePlatformAdminRoute,
  normalizePlatformAdminEmails,
} from './platformAdminRoutes.js';

const tenantA = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const tenantB = '2d2aa51c-c29c-4602-8d2c-60a19c482219';
const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
const actor = { id: userId, email: 'admin@example.com', active: true, isOwner: false };

function request(path = '/api/platform-admin/status', method = 'GET', headers = {}) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: { Cookie: 'recruitos_session=' + token, ...headers },
  });
}

function routeHarness({ users = [actor], session = { userId, expiresAt: Date.now() + 60_000 }, member = true, admin = true } = {}) {
  const calls = [];
  const audits = [];
  const platformAdmin = {
    tenantId: tenantA,
    async isActiveMembership(id) { calls.push(['membership', id]); return member; },
    async isActiveAdmin(email) { calls.push(['admin', email]); return admin; },
    async listWorkspaces(currentTenantId) { calls.push(['list', currentTenantId]); return [{ id: tenantA, isCurrentTenant: true }]; },
    async getWorkspaceDetails(id) { calls.push(['details', id]); return { workspace: { id, name: 'Workspace' }, members: { active: 1, suspended: 0, other: 0, roleCounts: { owner: 1 } }, usage: { stores: ['roles'], storeCount: 1, lastUpdatedAt: null }, capabilities: { billingDetails: false } }; },
    async getWorkspaceControls(id) { calls.push(['controls', id]); return { tenant_id: id, status: 'active', feature_overrides: {} }; },
    async listWorkspaceAudit(id, limit) { calls.push(['audit', id, limit]); return []; },
    async updateWorkspaceControls(id, email, update, key) {
      calls.push(['updateControls', id, email, update, key]);
      return {
        ok: true,
        controls: {
          tenant_id: id,
          status: update.status || 'active',
          feature_overrides: update.featureOverrides || {},
          reason: update.reason,
        },
        replayed: false,
      };
    },
    async writeAudit(event) { audits.push(event); },
  };
  const stores = { async readStore(key) { calls.push(['store', key]); return key === 'users' ? users : null; } };
  const sessions = {
    async get(value) { calls.push(['session', value]); return session; },
    async revoke(value) { calls.push(['revoke', value]); },
  };
  return { platformAdmin, stores, sessions, calls, audits };
}

test('normalizes and deduplicates platform-admin bootstrap emails', () => {
  assert.deepEqual(normalizePlatformAdminEmails(' Admin@example.com,admin@example.com,invalid,second@example.org '), [
    'admin@example.com',
    'second@example.org',
  ]);
});

test('fails closed when the request tenant user store is missing', async () => {
  const h = routeHarness();
  h.stores.readStore = async () => null;
  const response = await handlePlatformAdminRoute(request(), { ...h, currentTenantId: tenantA });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'PLATFORM_ADMIN_AUTH_STORE_UNAVAILABLE');
  assert.equal(h.calls.some(([name]) => name === 'admin'), false);
});

test('revokes a durable session when request-tenant membership is inactive', async () => {
  const h = routeHarness({ member: false });
  const response = await handlePlatformAdminRoute(request(), { ...h, currentTenantId: tenantA });
  assert.equal(response.status, 401);
  assert.ok(h.calls.some(([name]) => name === 'revoke'));
  assert.equal(h.calls.some(([name]) => name === 'admin'), false);
});

test('allows a signed-in non-admin to read only their own platform-admin status', async () => {
  const h = routeHarness({ admin: false });
  const response = await handlePlatformAdminRoute(request(), { ...h, currentTenantId: tenantA });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body, {
    enabled: true,
    isPlatformAdmin: false,
    email: actor.email,
    capabilities: {
      workspaceRegistry: true,
      workspaceDetails: true,
      workspaceControls: false,
      workspaceControlsRead: true,
      workspaceAudit: true,
      planManagement: false,
      trialManagement: false,
      creditAdjustments: false,
    },
  });
});

test('rejects a non-admin before any global workspace listing or audit write', async () => {
  const h = routeHarness({ admin: false });
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), { ...h, currentTenantId: tenantA });
  assert.equal(response.status, 403);
  assert.equal(h.calls.some(([name]) => name === 'list'), false);
  assert.equal(h.audits.length, 0);
});

test('lists global workspace metadata and audits only after active platform-admin authorization', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), { ...h, currentTenantId: tenantA });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.workspaces[0].isCurrentTenant, true);
  assert.deepEqual(h.audits[0], {
    actorEmail: actor.email,
    action: 'list_workspaces',
    entityType: 'Workspace',
    details: { count: 1 },
  });
  assert.ok(h.calls.some(([name, value]) => name === 'list' && value === tenantA));
});

test('fails closed for unsupported platform-admin routes instead of returning null to the proxy', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantB + '/plan', 'PATCH'), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 501);
  assert.equal((await response.json()).code, 'PLATFORM_ADMIN_ROUTE_NOT_IMPLEMENTED');
});

test('rejects cross-origin platform-admin requests', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/status', 'GET', { Origin: 'https://attacker.example' }), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 403);
});

test('pins membership queries to the immutable request tenant', async () => {
  const captured = [];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    fetchImpl: async (url) => {
      const target = new URL(url);
      captured.push(target);
      return Response.json([{ tenant_id: tenantA, user_id: userId, status: 'active' }]);
    },
  });
  assert.equal(await repository.isActiveMembership(userId), true);
  assert.equal(captured[0].searchParams.get('tenant_id'), 'eq.' + tenantA);
  assert.equal(captured[0].searchParams.get('user_id'), 'eq.' + userId);
});

test('rejects a membership response outside the request tenant', async () => {
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    fetchImpl: async () => Response.json([{ tenant_id: tenantB, user_id: userId, status: 'active' }]),
  });
  await assert.rejects(() => repository.isActiveMembership(userId), /outside the request tenant/);
});

test('platform-admin bootstrap ignores existing rows and never reactivates a revoked admin', async () => {
  const calls = [];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    adminEmails: ' Admin@example.com,invalid ',
    fetchImpl: async (url, init = {}) => {
      const target = new URL(url);
      calls.push({ target, init });
      if (init.method === 'POST') return new Response(null, { status: 204 });
      return Response.json([{ email: 'admin@example.com', status: 'revoked' }]);
    },
  });
  assert.equal(await repository.isActiveAdmin('ADMIN@example.com'), false);
  assert.equal(calls[0].target.searchParams.get('on_conflict'), 'email');
  assert.match(calls[0].init.headers.Prefer, /resolution=ignore-duplicates/);
  assert.equal(JSON.parse(calls[0].init.body)[0].status, 'active');
});

test('lists metadata across tenants without selecting workspace payloads and validates registry references', async () => {
  const calls = [];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    fetchImpl: async (url) => {
      const target = new URL(url);
      calls.push(target);
      if (target.pathname.endsWith('/agencies')) return Response.json([
        { id: tenantA, name: 'A', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' },
        { id: tenantB, name: 'B', created_at: '2026-01-03T00:00:00Z', updated_at: '2026-01-04T00:00:00Z' },
      ]);
      if (target.pathname.endsWith('/workspace_stores')) return Response.json([
        { tenant_id: tenantA, store_key: 'users', updated_at: '2026-01-05T00:00:00Z' },
        { tenant_id: tenantB, store_key: 'workspace', updated_at: '2026-01-06T00:00:00Z' },
      ]);
      if (target.pathname.endsWith('/workspace_memberships')) return Response.json([
        { tenant_id: tenantA, status: 'active' },
        { tenant_id: tenantB, status: 'suspended' },
      ]);
      throw new Error('Unexpected platform-admin table.');
    },
  });
  const rows = await repository.listWorkspaces(tenantA);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].activeMembers, 1);
  assert.deepEqual(rows[0].stores, ['users']);
  assert.equal(rows[0].isCurrentTenant, true);
  assert.equal(rows[1].activeMembers, 0);
  assert.equal(rows[1].isCurrentTenant, false);
  const storeSelect = calls.find((url) => url.pathname.endsWith('/workspace_stores')).searchParams.get('select');
  assert.equal(storeSelect.includes('payload'), false);
});

test('rejects non-admin access before reading cross-tenant controls, audit or details', async () => {
  const paths = [
    '/api/platform-admin/workspaces/' + tenantB + '/controls',
    '/api/platform-admin/workspaces/' + tenantB + '/audit',
    '/api/platform-admin/workspaces/' + tenantB + '/details',
  ];
  for (const path of paths) {
    const h = routeHarness({ admin: false });
    const response = await handlePlatformAdminRoute(request(path), { ...h, currentTenantId: tenantA });
    assert.equal(response.status, 403, path);
    assert.equal(h.calls.some(([name]) => ['controls', 'audit', 'details'].includes(name)), false, path);
    assert.equal(h.audits.length, 0, path);
  }
});

test('returns metadata-only workspace details and records a platform-admin audit event', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantB + '/details'), { ...h, currentTenantId: tenantA });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.details.workspace.id, tenantB);
  assert.deepEqual(body.details.usage.stores, ['roles']);
  assert.equal('plan' in body.details, false);
  assert.equal('aiCredits' in body.details, false);
  assert.ok(h.calls.some(([name, id]) => name === 'details' && id === tenantB));
  assert.equal(h.audits[0].action, 'view_workspace_details');
  assert.equal(h.audits[0].targetTenantId, tenantB);
});

test('allows active platform admins to read controls and audit after authorization', async () => {
  for (const [path, methodName] of [
    ['/api/platform-admin/workspaces/' + tenantB + '/controls', 'controls'],
    ['/api/platform-admin/workspaces/' + tenantB + '/audit', 'audit'],
  ]) {
    const h = routeHarness();
    const response = await handlePlatformAdminRoute(request(path), { ...h, currentTenantId: tenantA });
    assert.equal(response.status, 200, path);
    assert.ok(h.calls.some(([name, id]) => name === methodName && id === tenantB), path);
    assert.ok(h.calls.some(([name]) => name === 'admin'), path);
  }
});

test('reads workspace details with tenant filters and never selects workspace payloads or AI ledger rows', async () => {
  const calls = [];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    fetchImpl: async (url) => {
      const target = new URL(url);
      calls.push(target);
      if (target.pathname.endsWith('/agencies')) return Response.json([{ id: tenantB, name: 'B', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z' }]);
      if (target.pathname.endsWith('/workspace_stores')) return Response.json([{ tenant_id: tenantB, store_key: 'roles', updated_at: '2026-01-05T00:00:00Z' }]);
      if (target.pathname.endsWith('/workspace_memberships')) return Response.json([{ tenant_id: tenantB, role_key: 'owner', status: 'active' }, { tenant_id: tenantB, role_key: '__proto__', status: 'active' }, { tenant_id: tenantB, role_key: 'viewer', status: 'suspended' }]);
      throw new Error('Unexpected platform-admin table.');
    },
  });
  const details = await repository.getWorkspaceDetails(tenantB);
  assert.equal(details.workspace.id, tenantB);
  assert.deepEqual(details.members, { active: 2, suspended: 1, other: 0, roleCounts: { owner: 1, ['__proto__']: 1 } });
  assert.equal(Object.hasOwn(details.members.roleCounts, '__proto__'), true);
  assert.deepEqual(details.usage.stores, ['roles']);
  const storeCall = calls.find((url) => url.pathname.endsWith('/workspace_stores'));
  const memberCall = calls.find((url) => url.pathname.endsWith('/workspace_memberships'));
  assert.equal(storeCall.searchParams.get('tenant_id'), 'eq.' + tenantB);
  assert.equal(memberCall.searchParams.get('tenant_id'), 'eq.' + tenantB);
  assert.equal(storeCall.searchParams.get('select').includes('payload'), false);
  assert.equal(calls.some((url) => url.pathname.endsWith('/ai_credit_ledger')), false);
});

test('rejects workspace details containing a row outside the requested tenant', async () => {
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    fetchImpl: async (url) => {
      const target = new URL(url);
      if (target.pathname.endsWith('/agencies')) return Response.json([{ id: tenantB, name: 'B' }]);
      if (target.pathname.endsWith('/workspace_stores')) return Response.json([{ tenant_id: tenantA, store_key: 'users' }]);
      return Response.json([]);
    },
  });
  await assert.rejects(() => repository.getWorkspaceDetails(tenantB), /outside the target tenant/);
});

test('rejects workspace metadata whose tenant is absent from the agency registry', async () => {
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    fetchImpl: async (url) => {
      const target = new URL(url);
      if (target.pathname.endsWith('/agencies')) return Response.json([{ id: tenantA, name: 'A' }]);
      if (target.pathname.endsWith('/workspace_stores')) return Response.json([{ tenant_id: tenantB, store_key: 'users' }]);
      return Response.json([]);
    },
  });
  await assert.rejects(() => repository.listWorkspaces(tenantA), /outside the agency registry/);
});

const controlPath = '/api/platform-admin/workspaces/' + tenantB + '/controls';
function patchControls(body, { idempotencyKey = 'platform-admin-test-key-001', path = controlPath, contentLength = null } = {}) {
  return new Request('https://recruitos.test' + path, {
    method: 'PATCH',
    headers: {
      Cookie: 'recruitos_session=' + token,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...(contentLength == null ? {} : { 'Content-Length': String(contentLength) }),
    },
    body: JSON.stringify(body),
  });
}

test('denies non-admin workspace-control mutations before invoking the RPC', async () => {
  const h = routeHarness({ admin: false });
  const response = await handlePlatformAdminRoute(patchControls({ status: 'suspended', reason: 'Owner requested suspension' }), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 403);
  assert.equal(h.calls.some(([name]) => name === 'updateControls'), false);
  assert.equal(h.audits.length, 0);
});

test('requires an idempotency key before workspace-control mutation', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(patchControls({ status: 'suspended', reason: 'Owner requested suspension' }, { idempotencyKey: '' }), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 400);
  assert.equal(h.calls.some(([name]) => name === 'updateControls'), false);
});

test('rejects an oversized declared body before parsing or invoking the RPC', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(patchControls({
    status: 'suspended',
    reason: 'Owner requested suspension',
  }, { contentLength: 20_000 }), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 413);
  assert.equal(h.calls.some(([name]) => name === 'updateControls'), false);
});

test('cancels an oversized streamed control body before invoking the RPC', async () => {
  const h = routeHarness();
  let cancelled = false;
  const request = {
    url: 'https://recruitos.test' + controlPath,
    method: 'PATCH',
    headers: new Headers({
      Cookie: 'recruitos_session=' + token,
      'Idempotency-Key': 'platform-admin-stream-key-001',
    }),
    body: {
      getReader() {
        return {
          async read() { return { done: false, value: new Uint8Array(16_385) }; },
          async cancel() { cancelled = true; },
        };
      },
    },
  };
  const response = await handlePlatformAdminRoute(request, { ...h, currentTenantId: tenantA });
  assert.equal(response.status, 413);
  assert.equal(cancelled, true);
  assert.equal(h.calls.some(([name]) => name === 'updateControls'), false);
});

test('rejects unknown feature overrides before workspace-control mutation', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(patchControls({ featureOverrides: { unknownFeature: true }, reason: 'Owner requested change' }), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 400);
  assert.equal(h.calls.some(([name]) => name === 'updateControls'), false);
});

test('valid workspace-control mutation delegates to the atomic RPC and does not write a second audit event', async () => {
  const h = routeHarness();
  const response = await handlePlatformAdminRoute(patchControls({
    status: 'suspended',
    featureOverrides: { reports: 'limited', ats: false },
    reason: 'Owner requested suspension',
  }), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.ok, true);
  assert.equal(body.controls.tenant_id, tenantB);
  assert.equal(body.controls.status, 'suspended');
  assert.equal(body.replayed, false);
  const call = h.calls.find(([name]) => name === 'updateControls');
  assert.equal(call[1], tenantB);
  assert.equal(call[2], actor.email);
  assert.equal(call[3].featureOverrides.ats, false);
  assert.deepEqual(Object.keys(call[3].featureOverrides), ['ats', 'reports']);
  assert.equal(call[4], 'platform-admin-test-key-001');
  assert.equal(h.audits.length, 0, 'the database RPC owns the atomic audit insert');
});

test('maps an idempotency-key payload conflict to HTTP 409', async () => {
  const h = routeHarness();
  h.platformAdmin.updateWorkspaceControls = async () => ({ ok: false, code: 'IDEMPOTENCY_KEY_REUSED' });
  const response = await handlePlatformAdminRoute(patchControls({ status: 'suspended', reason: 'Owner requested suspension' }), {
    ...h,
    currentTenantId: tenantA,
  });
  assert.equal(response.status, 409);
});

test('platform control repository calls only the tenant-scoped atomic RPC and accepts a replay result', async () => {
  const calls = [];
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    cryptoImpl: webcrypto,
    fetchImpl: async (url, init) => {
      const target = new URL(url);
      calls.push({ target, init });
      assert.equal(target.pathname, '/rest/v1/rpc/recruitos_update_platform_workspace_controls');
      return Response.json({
        ok: true,
        controls: { tenant_id: tenantB, status: 'suspended', feature_overrides: { ats: false } },
        replayed: true,
      });
    },
  });
  const result = await repository.updateWorkspaceControls(
    tenantB,
    actor.email,
    { status: 'suspended', featureOverrides: { ats: false }, reason: 'Owner requested suspension' },
    'platform-admin-test-key-001',
  );
  assert.equal(result.ok, true);
  assert.equal(result.replayed, true);
  assert.equal(result.controls.tenant_id, tenantB);
  const payload = JSON.parse(calls[0].init.body);
  assert.equal(payload.p_tenant_id, tenantB);
  assert.equal(payload.p_actor_email, actor.email);
  assert.equal(payload.p_idempotency_key, 'platform-admin-test-key-001');
  assert.match(payload.p_request_hash, /^[a-f0-9]{64}$/);
});

test('platform control repository rejects a cross-tenant RPC response', async () => {
  const repository = createPlatformAdminRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId: tenantA,
    cryptoImpl: webcrypto,
    fetchImpl: async () => Response.json({
      ok: true,
      controls: { tenant_id: tenantA, status: 'active', feature_overrides: {} },
      replayed: false,
    }),
  });
  await assert.rejects(
    () => repository.updateWorkspaceControls(
      tenantB, actor.email, { status: 'active', reason: 'Restore workspace access' }, 'platform-admin-test-key-002',
    ),
    /unexpected tenant or row/,
  );
});
