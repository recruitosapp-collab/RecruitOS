import test from 'node:test';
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
      workspaceDetails: false,
      workspaceControls: false,
      workspaceAudit: false,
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
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantB + '/controls'), {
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
