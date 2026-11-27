import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const token = 'requirements-read-session';
const owner = { id: 'owner-1', name: 'Owner', roleId: 'owner', isOwner: true, active: true };
const roles = [{ id: 'owner', name: 'Owner', modules: ['Requirements'], canEdit: true }];
const workspace = {
  clients: [],
  requirements: [
    { id: 'job-1', role: 'React Engineer', status: 'Open', priority: 'High', clientId: 'client-1', client: 'Acme', updatedAt: '2026-11-27T00:00:00.000Z' },
    { id: 'job-2', role: 'Java Engineer', status: 'Interview', priority: 'Medium', clientId: 'client-2', client: 'Beta', updatedAt: '2026-11-26T00:00:00.000Z' },
  ],
  candidates: [],
  interviews: [],
  workspaceData: {},
};

function request(query = '') {
  return new Request('https://recruitos.test/api/workspace' + query, {
    headers: { cookie: 'recruitos_session=' + token },
  });
}

function harness({ actor = owner, settings = {}, registryPage = null, registryError = null } = {}) {
  const calls = [];
  const data = { users: [actor], roles, settings, workspace };
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async listRequirementRegistry(query) {
      calls.push(query);
      if (registryError) throw registryError;
      return registryPage || {
        rows: [{ id: 'job-rel-1', role: 'Platform Engineer', status: 'Open', priority: 'High', skills: [] }],
        total: 1, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'relational',
      };
    },
  };
  const sessions = {
    async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; },
    async revoke() {},
  };
  return { stores, sessions, calls };
}

test('authorized owner receives tenant-scoped relational requirement pages and URL tenant IDs are ignored', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(request('?view=requirements&q=Platform&page=2&pageSize=10&tenantId=other-tenant'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rows[0].id, 'job-rel-1');
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].page, 2);
  assert.equal(Object.hasOwn(h.calls[0], 'tenantId'), false);
});

test('role denial occurs before requirement registry storage is queried', async () => {
  const viewer = { ...owner, roleId: 'viewer', isOwner: false };
  const h = harness({ actor: viewer });
  const response = await handleWorkspaceRoute(request('?view=requirements'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.length, 0);
});

test('plan entitlement denial occurs before requirement registry storage is queried', async () => {
  const h = harness({ settings: { billing: { enforcementEnabled: true, planId: 'free', entitlementOverrides: { features: { requirements: false } } } } });
  const response = await handleWorkspaceRoute(request('?view=requirements'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.length, 0);
});

test('invalid filters return 400 without querying the registry', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(request('?view=requirements&status=Unknown'), h);
  assert.equal(response.status, 400);
  assert.equal(h.calls.length, 0);
});

test('incomplete relational projection falls back to the complete workspace compatibility register', async () => {
  const h = harness({ registryPage: {
    rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility',
  } });
  const response = await handleWorkspaceRoute(request('?view=requirements&status=Open'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'workspace_compatibility');
  assert.equal(body.total, 1);
  assert.equal(body.rows[0].id, 'job-1');
});

test('missing read RPC fails closed with a safe migration error', async () => {
  const h = harness();
  delete h.stores.listRequirementRegistry;
  const response = await handleWorkspaceRoute(request('?view=requirements'), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'REQUIREMENT_REGISTRY_READ_UNAVAILABLE');
});

test('RPC transport errors fail closed without leaking database details', async () => {
  const h = harness({ registryError: new Error('secret schema detail') });
  const response = await handleWorkspaceRoute(request('?view=requirements'), h);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, 'REQUIREMENT_REGISTRY_READ_UNAVAILABLE');
  assert.doesNotMatch(body.error, /secret schema detail/);
});
