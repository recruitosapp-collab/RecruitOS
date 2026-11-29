import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePlatformAdminRoute } from './platformAdminRoutes.js';

const actor = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test', active: true };
const expiresAt = Date.now() + 60_000;

function harness({
  session = { userId: actor.id, expiresAt },
  users = [actor],
  isPlatformAdmin = true,
  failRegistry = false,
  workspaces = [],
  failList = false,
  failAudit = false,
  failControlsUpdate = false,
} = {}) {
  const calls = { storeReads: 0, sessionReads: 0, revoked: [], registry: [], workspaceLists: 0, audits: [], controls: [], controlsAudits: [], controlUpdates: [], workspaceAudit: [] };
  return {
    calls,
    sessions: {
      async get(token) { calls.sessionReads += 1; calls.token = token; return session; },
      async revoke(token) { calls.revoked.push(token); },
    },
    stores: {
      async readStore(key) { calls.storeReads += 1; calls.storeKey = key; return users; },
    },
    repository: {
      async isPlatformAdmin(email) {
        calls.registry.push(email);
        if (failRegistry) throw new Error('registry unavailable');
        return isPlatformAdmin;
      },
      async listWorkspaces() {
        calls.workspaceLists += 1;
        if (failList) throw new Error('workspace listing unavailable');
        return workspaces;
      },
      async recordWorkspaceListAudit(input) {
        calls.audits.push(input);
        if (failAudit) throw new Error('audit unavailable');
        return true;
      },
      async updateWorkspaceControls(input) {
        calls.controlUpdates.push(input);
        if (failControlsUpdate) throw new Error('atomic controls update unavailable');
        return {
          controls: { tenant_id: input.targetTenantId, status: input.status || 'active', feature_overrides: input.featureOverrides || {}, reason: input.reason || null },
          auditEventId: '33333333-3333-4333-8333-333333333333',
        };
      },
      async getWorkspaceControls(targetTenantId) {
        calls.controls.push(targetTenantId);
        return { tenant_id: targetTenantId, status: 'active', feature_overrides: {} };
      },
      async recordWorkspaceControlsAudit(input) {
        calls.controlsAudits.push(input);
        if (failAudit) throw new Error('audit unavailable');
        return true;
      },
      async listWorkspaceAudit(targetTenantId, limit) {
        calls.workspaceAudit.push({ targetTenantId, limit });
        return [{ id: 'event-1' }];
      },
      async getWorkspaceDetails(targetTenantId) {
        calls.details = targetTenantId;
        return { workspace: { id: targetTenantId, name: 'Alpha' } };
      },
      async recordWorkspaceDetailsAudit(input) {
        calls.detailsAudit = input;
        return true;
      },
    },
  };
}

function request(path = '/api/platform-admin/status', cookie = 'recruitos_session=valid-token', origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example' + path, {
    method: 'GET',
    headers: { ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) },
  });
}
function patchRequest(path, body, origin = 'https://recruitos.example') {
  return new Request('https://recruitos.example' + path, {
    method: 'PATCH',
    headers: { Cookie: 'recruitos_session=valid-token', ...(origin ? { Origin: origin } : {}), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('requires a session before reading the platform-admin registry', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/status', ''), h);
  assert.equal(response.status, 401);
  assert.equal(h.calls.registry.length, 0);
  assert.equal(h.calls.storeReads, 0);
});

test('returns the authenticated user platform-admin status without exposing registry data', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(request(), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enabled: true, isPlatformAdmin: true, email: actor.email });
  assert.equal(h.calls.storeKey, 'users');
  assert.deepEqual(h.calls.registry, [actor.email]);
});

test('returns false for an authenticated non-platform-admin user', async () => {
  const h = harness({ isPlatformAdmin: false });
  const response = await handlePlatformAdminRoute(request(), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { enabled: true, isPlatformAdmin: false, email: actor.email });
});

test('rejects a mismatched Origin before session or registry access', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/status', 'recruitos_session=valid-token', 'https://attacker.example'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.sessionReads, 0);
  assert.equal(h.calls.registry.length, 0);
});

test('expires missing or expired durable sessions without querying platform admins', async () => {
  const h = harness({ session: { userId: actor.id, expiresAt: Date.now() - 1 } });
  const response = await handlePlatformAdminRoute(request(), h);
  assert.equal(response.status, 401);
  assert.match(response.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal(h.calls.storeReads, 0);
  assert.equal(h.calls.sessionReads, 1);
  assert.equal(h.calls.registry.length, 0);
});

test('does not read the tenant user store when the durable session lookup misses', async () => {
  const h = harness({ session: null });
  const response = await handlePlatformAdminRoute(request(), h);
  assert.equal(response.status, 401);
  assert.equal(h.calls.sessionReads, 1);
  assert.equal(h.calls.storeReads, 0);
  assert.equal(h.calls.registry.length, 0);
});

test('revokes a session when the tenant user is inactive', async () => {
  const h = harness({ users: [{ ...actor, active: false }] });
  const response = await handlePlatformAdminRoute(request(), h);
  assert.equal(response.status, 401);
  assert.deepEqual(h.calls.revoked, ['valid-token']);
  assert.equal(h.calls.registry.length, 0);
});

test('fails closed when the platform-admin registry is unavailable', async () => {
  const h = harness({ failRegistry: true });
  const response = await handlePlatformAdminRoute(request(), h);
  assert.equal(response.status, 503);
  assert.equal(h.calls.registry.length, 1);
});

test('lists workspaces and records an audit event for an authenticated platform admin', async () => {
  const workspaces = [{ id: 'tenant-a', name: 'Alpha', activeMembers: 2, stores: ['workspace'] }];
  const h = harness({ workspaces });
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { workspaces });
  assert.equal(h.calls.workspaceLists, 1);
  assert.deepEqual(h.calls.audits, [{ actorEmail: actor.email, count: 1 }]);
});

test('denies workspace listing to an authenticated non-platform-admin', async () => {
  const h = harness({ isPlatformAdmin: false });
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.workspaceLists, 0);
  assert.equal(h.calls.audits.length, 0);
});

test('fails closed when workspace listing or audit persistence is unavailable', async () => {
  const listFailure = harness({ failList: true });
  const listResponse = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), listFailure);
  assert.equal(listResponse.status, 503);
  assert.equal(listFailure.calls.audits.length, 0);

  const auditFailure = harness({ workspaces: [{ id: 'tenant-a' }], failAudit: true });
  const auditResponse = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces'), auditFailure);
  assert.equal(auditResponse.status, 503);
  assert.equal(auditFailure.calls.workspaceLists, 1);
});

test('reads workspace controls only for a platform admin and records the view', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/controls'), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { controls: {
    tenant_id: '11111111-1111-4111-8111-111111111111', status: 'active', feature_overrides: {},
  } });
  assert.deepEqual(h.calls.controls, ['11111111-1111-4111-8111-111111111111']);
  assert.deepEqual(h.calls.controlsAudits, [{
    actorEmail: actor.email, targetTenantId: '11111111-1111-4111-8111-111111111111',
  }]);
});

test('denies non-platform-admin before reading workspace controls', async () => {
  const h = harness({ isPlatformAdmin: false });
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/controls'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.controls.length, 0);
  assert.equal(h.calls.controlsAudits.length, 0);
});

test('returns not found for a missing workspace without writing an audit event', async () => {
  const h = harness();
  h.repository.getWorkspaceControls = async () => null;
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/controls'), h);
  assert.equal(response.status, 404);
  assert.equal(h.calls.controlsAudits.length, 0);
});

test('lists tenant-scoped platform audit events only for a platform admin', async () => {
  const h = harness();
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/audit?limit=50'), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { events: [{ id: 'event-1' }] });
  assert.deepEqual(h.calls.workspaceAudit, [{ targetTenantId: '11111111-1111-4111-8111-111111111111', limit: '50' }]);
});

test('denies non-platform-admin before reading tenant audit events', async () => {
  const h = harness({ isPlatformAdmin: false });
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/11111111-1111-4111-8111-111111111111/audit'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.workspaceAudit.length, 0);
});

test('reads aggregate workspace details and records the platform-admin view', async () => {
  const h = harness();
  const id = '11111111-1111-4111-8111-111111111111';
  const response = await handlePlatformAdminRoute(request('/api/platform-admin/workspaces/' + id + '/details'), h);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { details: { workspace: { id, name: 'Alpha' } } });
  assert.equal(h.calls.details, id);
  assert.deepEqual(h.calls.detailsAudit, { actorEmail: actor.email, targetTenantId: id });
});


test('PATCH workspace controls uses the authenticated platform-admin email and one atomic audited repository call', async () => {
  const h = harness();
  const targetTenantId = '22222222-2222-4222-8222-222222222222';
  const response = await handlePlatformAdminRoute(patchRequest('/api/platform-admin/workspaces/' + targetTenantId + '/controls', {
    status: 'suspended', featureOverrides: { crm: false }, reason: 'policy review',
  }), h);
  assert.equal(response.status, 200);
  assert.deepEqual(h.calls.controlUpdates, [{
    targetTenantId, actorEmail: actor.email, status: 'suspended',
    featureOverrides: { crm: false }, reason: 'policy review',
  }]);
  assert.equal(h.calls.controlsAudits.length, 0);
});

test('PATCH workspace controls rejects non-admins, cross-origin requests and client-supplied actor fields', async () => {
  const target = '/api/platform-admin/workspaces/22222222-2222-4222-8222-222222222222/controls';
  const nonAdmin = harness({ isPlatformAdmin: false });
  assert.equal((await handlePlatformAdminRoute(patchRequest(target, { status: 'suspended', reason: 'policy review' }), nonAdmin)).status, 403);
  assert.equal(nonAdmin.calls.controlUpdates.length, 0);

  const crossOrigin = harness();
  assert.equal((await handlePlatformAdminRoute(patchRequest(target, { status: 'suspended', reason: 'policy review' }, 'https://evil.example'), crossOrigin)).status, 403);
  assert.equal(crossOrigin.calls.controlUpdates.length, 0);

  const spoofedActor = harness();
  assert.equal((await handlePlatformAdminRoute(patchRequest(target, {
    status: 'suspended', reason: 'policy review', actorEmail: 'attacker@example.test',
  }), spoofedActor)).status, 400);
  assert.equal(spoofedActor.calls.controlUpdates.length, 0);
});

test('PATCH workspace controls fails closed when the atomic database RPC is unavailable', async () => {
  const h = harness({ failControlsUpdate: true });
  const response = await handlePlatformAdminRoute(patchRequest('/api/platform-admin/workspaces/22222222-2222-4222-8222-222222222222/controls', {
    status: 'suspended', reason: 'policy review',
  }), h);
  assert.equal(response.status, 503);
  assert.equal(h.calls.controlUpdates.length, 1);
});
