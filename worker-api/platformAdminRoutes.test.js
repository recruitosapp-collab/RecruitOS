import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePlatformAdminRoute } from './platformAdminRoutes.js';

const admin = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Platform Admin', email: 'admin@example.com', active: true };
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';

function request(path = '/api/platform-admin/status', method = 'GET', body, headers = {}) {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: { Cookie: 'recruitos_session=' + token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function harness({ isAdmin = true, actor = admin } = {}) {
  const audit = [];
  const calls = [];
  const platformAdmin = {
    async isActiveAdmin(email) { calls.push(['isActiveAdmin', email]); return isAdmin; },
    async listWorkspaces(current) { calls.push(['listWorkspaces', current]); return [{ id: tenantId }]; },
    async getControls(id) { calls.push(['getControls', id]); return { tenant_id: id, status: 'active' }; },
    async updateControls(input) { calls.push(['updateControls', input]); return { tenant_id: input.targetTenantId, status: input.status || 'active', feature_overrides: input.featureOverrides || {}, reason: input.reason }; },
    async setPlan(input) { calls.push(['setPlan', input]); return { planId: input.planId }; },
    async manageTrial(input) { calls.push(['manageTrial', input]); return { action: input.action }; },
    async adjustCredits(input) { calls.push(['adjustCredits', input]); return { creditsDelta: input.creditsDelta }; },
    async listAudit(id, limit) { calls.push(['listAudit', id, limit]); return [{ id: 'audit-1' }]; },
    async getWorkspaceDetails(id) { calls.push(['getWorkspaceDetails', id]); return { workspace: { id } }; },
    async writeAudit(input) { audit.push(input); },
  };
  const stores = { async readStore(key) { return key === 'users' ? [actor] : null; } };
  const sessions = { async get() { return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { platformAdmin, stores, sessions, audit, calls };
}

test('platform admin status is available to a signed-in user without admin privileges', async () => {
  const h = harness({ isAdmin: false });
  const response = await handlePlatformAdminRoute(request(), { ...h, currentTenantId: tenantId });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enabled: true, isPlatformAdmin: false, email: admin.email });
});

test('platform admin endpoints reject non-admin users and cross-origin requests', async () => {
  const h = harness({ isAdmin: false });
  const denied = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), { ...h, currentTenantId: tenantId });
  assert.equal(denied.status, 403);
  const blocked = await handlePlatformAdminRoute(request('/api/platform-admin/status', 'GET', undefined, { Origin: 'https://attacker.example' }), { ...h, currentTenantId: tenantId });
  assert.equal(blocked.status, 403);
});

test('platform admin can list workspaces and audit the operation', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), { ...h, currentTenantId: tenantId });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).workspaces[0].id, tenantId);
  assert.equal(h.audit[0].action, 'list_workspaces');
});

test('platform admin can update workspace controls with reason and audit trail', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/controls', 'PATCH', {
    status: 'suspended', featureOverrides: { crm: false }, reason: 'Abuse investigation',
  }), { ...h, currentTenantId: tenantId });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).controls.status, 'suspended');
  assert.equal(h.audit[0].action, 'update_workspace_controls');
});

test('platform admin routes support plan, trial, credits, audit and workspace details', async () => {
  const h = harness();
  const base = { ...h, currentTenantId: tenantId };
  assert.equal((await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/plan', 'PATCH', { planId: 'growth', reason: 'Approved upgrade' }), base)).status, 200);
  assert.equal((await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/trial', 'PATCH', { action: 'extend', days: 7, reason: 'Customer request' }), base)).status, 200);
  assert.equal((await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/credits', 'POST', { creditsDelta: 100, reason: 'Service recovery' }), base)).status, 200);
  assert.equal((await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/audit'), base)).status, 200);
  assert.equal((await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + tenantId + '/details'), base)).status, 200);
  assert.ok(h.calls.some((call) => call[0] === 'adjustCredits'));
});

test('platform admin falls back before tenant users are migrated', async () => {
  const h = harness();
  h.stores.readStore = async () => null;
  assert.equal(await handlePlatformAdminRoute(request('/api/platform-admin/status'), { ...h, currentTenantId: tenantId }), null);
});


const foreignTenantId = '11111111-2222-4222-8222-333333333333';

test('rejects non-admin cross-tenant reads and writes before invoking tenant operations', async () => {
  const protectedRequests = [
    { method: 'GET', path: '/api/platform-admin/workspaces' },
    { method: 'GET', path: '/api/platform-admin/workspaces/' + foreignTenantId + '/controls' },
    { method: 'PATCH', path: '/api/platform-admin/workspaces/' + foreignTenantId + '/controls', body: { status: 'suspended', reason: 'Security review' } },
    { method: 'PATCH', path: '/api/platform-admin/workspaces/' + foreignTenantId + '/plan', body: { planId: 'growth', reason: 'Approved upgrade' } },
    { method: 'PATCH', path: '/api/platform-admin/workspaces/' + foreignTenantId + '/trial', body: { action: 'extend', days: 7, reason: 'Customer request' } },
    { method: 'POST', path: '/api/platform-admin/workspaces/' + foreignTenantId + '/credits', body: { creditsDelta: 10, reason: 'Service recovery' } },
    { method: 'GET', path: '/api/platform-admin/workspaces/' + foreignTenantId + '/audit' },
    { method: 'GET', path: '/api/platform-admin/workspaces/' + foreignTenantId + '/details' },
  ];

  for (const item of protectedRequests) {
    const h = harness({ isAdmin: false });
    const response = await handlePlatformAdminRoute(
      request(item.path, item.method, item.body),
      { ...h, currentTenantId: tenantId },
    );

    assert.equal(response.status, 403, item.method + ' ' + item.path);
    assert.deepEqual(h.calls, [['isActiveAdmin', 'admin@example.com']], item.path);
    assert.deepEqual(h.audit, [], item.path);
  }
});

test('platform admin targets the requested foreign tenant explicitly, not the session tenant', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(
    request('/api/platform-admin/workspaces/' + foreignTenantId + '/credits', 'POST', {
      creditsDelta: 10,
      reason: 'Verified support adjustment',
    }),
    { ...h, currentTenantId: tenantId },
  );

  assert.equal(response.status, 200);
  const adjustment = h.calls.find((call) => call[0] === 'adjustCredits');
  assert.ok(adjustment);
  assert.equal(adjustment[1].targetTenantId, foreignTenantId);
  assert.equal(h.audit[0].targetTenantId, foreignTenantId);
  assert.notEqual(adjustment[1].targetTenantId, tenantId);
});
