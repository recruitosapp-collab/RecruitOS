import test from 'node:test';
import assert from 'node:assert/strict';
import { handleTeamReadRoute } from './teamReadRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false, builtIn: true },
];
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
function request(path, method = 'GET', body, headers = {}) {
  return new Request(`https://recruitos.test${path}`, {
    method,
    headers: { Cookie: `recruitos_session=${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}
function harness({ actor = owner, users = [owner], initialRoles = roles, settings = {} } = {}) {
  const data = { users, roles: initialRoles.map((role) => ({ ...role, modules: [...role.modules] })), settings, 'audit-events': [] };
  const writes = [];
  const membershipRevokedUsers = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
    async replaceUsers(expected, next) {
      if (JSON.stringify(data.users) !== JSON.stringify(expected)) return { saved: false, reason: 'conflict' };
      data.users = next;
      return { saved: true };
    },
    async replaceUsersWithAudit(expected, next, events) {
      if (JSON.stringify(data.users) !== JSON.stringify(expected)) return { saved: false, reason: 'conflict' };
      for (const previous of expected) {
        const updated = next.find((user) => user.id === previous.id);
        if (previous.active === true && (!updated || updated.active !== true)) membershipRevokedUsers.push(previous.id);
      }
      data.users = next;
      data['audit-events'] = [...data['audit-events'], ...events];
      return { saved: true };
    },
    async replaceRolesWithAudit(expected, next, events) {
      if (JSON.stringify(data.roles) !== JSON.stringify(expected)) return { saved: false, reason: 'conflict' };
      data.roles = next;
      data['audit-events'] = [...data['audit-events'], ...events];
      return { saved: true };
    },
  };
  const revokedUsers = [];
  const sessions = { async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {}, async revokeUser(id) { revokedUsers.push(id); } };
  return { data, writes, stores, sessions, revokedUsers, membershipRevokedUsers };
}

test('owner reads and creates role definitions with audit history', async () => {
  const h = harness();
  const response = await handleTeamReadRoute(request('/api/roles', 'POST', {
    name: 'Account Executive', description: 'Client-facing role', modules: ['Dashboard', 'Leads & CRM'], canEdit: true, canManageTeam: false,
  }), h);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.role.name, 'Account Executive');
  assert.deepEqual(body.role.modules, ['Dashboard', 'Leads & CRM']);
  assert.equal(h.data.roles.length, 3);
  assert.equal(h.data['audit-events'][0].entityType, 'Role');
});

test('rejects duplicate role names and invalid module updates', async () => {
  const h = harness();
  const duplicate = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'recruiter', modules: [] }), h);
  assert.equal(duplicate.status, 400);
  const invalidCreate = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'Invalid modules', modules: ['Unknown'] }), h);
  assert.equal(invalidCreate.status, 400);
  const invalid = await handleTeamReadRoute(request('/api/roles/recruiter', 'PATCH', { modules: ['Unknown'] }), h);
  assert.equal(invalid.status, 400);
});

test('owner role remains full-access and cannot be removed', async () => {
  const h = harness();
  const patched = await handleTeamReadRoute(request('/api/roles/owner', 'PATCH', { modules: ['Candidates'], canEdit: false, canManageTeam: false }), h);
  const role = (await patched.json()).role;
  assert.equal(role.canEdit, true);
  assert.equal(role.canManageTeam, true);
  assert.equal(role.modules.length, 15);
  const removed = await handleTeamReadRoute(request('/api/roles/owner', 'DELETE'), h);
  assert.equal(removed.status, 400);
});

test('prevents deleting roles assigned to users and allows unused role deletion', async () => {
  const h = harness();
  h.data.users = [owner, { id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', roleId: 'recruiter', active: true }];
  const assigned = await handleTeamReadRoute(request('/api/roles/recruiter', 'DELETE'), h);
  assert.equal(assigned.status, 400);
  h.data.users = [owner];
  const deleted = await handleTeamReadRoute(request('/api/roles/recruiter', 'DELETE'), h);
  assert.equal(deleted.status, 200);
  assert.equal(h.data.roles.some((role) => role.id === 'recruiter'), false);
});

test('team directory requires team-management permission and returns public user fields', async () => {
  const recruiter = { ...owner, id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter, users: [owner, recruiter] });
  const denied = await handleTeamReadRoute(request('/api/users'), h);
  assert.equal(denied.status, 403);
  const ownerHarness = harness({ users: [owner, recruiter] });
  const allowed = await handleTeamReadRoute(request('/api/users'), ownerHarness);
  assert.equal(allowed.status, 200);
  const body = await allowed.json();
  assert.equal(body.users.length, 2);
  assert.equal(body.users[0].email, owner.email);
  assert.equal(body.users[0].permissions.canManageTeam, true);
  assert.deepEqual(body.roles.map((role) => role.id), ['owner', 'recruiter']);
});

test('fails closed when users have not been migrated and rejects cross-origin requests', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  const unavailable = await handleTeamReadRoute(request('/api/roles'), h);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
  const blocked = await handleTeamReadRoute(request('/api/roles', 'GET', undefined, { Origin: 'https://attacker.example' }), harness());
  assert.equal(blocked.status, 403);
});

test('owner reads the newest audit events with a bounded limit', async () => {
  const h = harness();
  h.data['audit-events'] = Array.from({ length: 120 }, (_, index) => ({ id: String(index) }));
  const response = await handleTeamReadRoute(request('/api/audit?limit=20'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.events.length, 20);
  assert.equal(body.events[0].id, '119');
  assert.equal(body.events.at(-1).id, '100');
});

test('creates a team member with a RecruitOS-compatible password hash and membership update', async () => {
  const h = harness();
  const response = await handleTeamReadRoute(request('/api/users', 'POST', {
    name: 'New Recruiter', email: 'NEW@EXAMPLE.TEST', password: 'long-password-123', roleId: 'recruiter',
  }), h);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.user.email, 'new@example.test');
  assert.equal(body.user.roleId, 'recruiter');
  assert.equal(h.data.users.length, 2);
  assert.match(h.data.users[1].passwordHash, /^[a-f0-9]{128}$/);
  assert.equal(h.data['audit-events'][0].action, 'created');
});

test('enforces plan seat limits before creating or reactivating team members', async () => {
  const h = harness({ settings: { billing: { enforcementEnabled: true, planId: 'free' } } });
  const response = await handleTeamReadRoute(request('/api/users', 'POST', {
    name: 'Second User', email: 'second@example.test', password: 'long-password-123', roleId: 'recruiter',
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.users.length, 1);
});

test('updates member role and active state, revoking sessions on deactivation', async () => {
  const member = { id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Recruiter', email: 'r@example.test', roleId: 'recruiter', isOwner: false, active: true };
  const h = harness({ users: [owner, member] });
  const response = await handleTeamReadRoute(request('/api/users/' + member.id, 'PATCH', { active: false }), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.users.find((user) => user.id === member.id).active, false);
  assert.deepEqual(h.revokedUsers, []);
  assert.deepEqual(h.membershipRevokedUsers, [member.id]);
});

test('prevents removing owners, self, and members with direct reports', async () => {
  const manager = { id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Manager', email: 'm@example.test', roleId: 'recruiter', isOwner: false, active: true };
  const report = { id: '8d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Report', email: 'report@example.test', roleId: 'recruiter', isOwner: false, active: true, reportsToId: manager.id };
  const h = harness({ users: [owner, manager, report] });
  const assigned = await handleTeamReadRoute(request('/api/users/' + manager.id, 'DELETE'), h);
  assert.equal(assigned.status, 400);
  const ownerDelete = await handleTeamReadRoute(request('/api/users/' + owner.id, 'DELETE'), h);
  assert.equal(ownerDelete.status, 400);
  h.data.users = [owner, manager];
  const removed = await handleTeamReadRoute(request('/api/users/' + manager.id, 'DELETE'), h);
  assert.equal(removed.status, 200);
  assert.equal(h.data.users.some((user) => user.id === manager.id), false);
  assert.deepEqual(h.revokedUsers, []);
  assert.deepEqual(h.membershipRevokedUsers, [manager.id]);
});

test('rejects stale concurrent user updates without overwriting newer data', async () => {
  const h = harness();
  h.stores.replaceUsersWithAudit = async () => ({ saved: false, reason: 'conflict' });
  const response = await handleTeamReadRoute(request('/api/users', 'POST', {
    name: 'New Recruiter', email: 'new@example.test', password: 'long-password-123', roleId: 'recruiter',
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.users.length, 1);
});


test('rejects oversized role and user mutation bodies before any persistence write', async () => {
  const h = harness();
  const cases = [
    request('/api/roles', 'POST', { name: 'x'.repeat(20_000), modules: [] }),
    request('/api/roles/recruiter', 'PATCH', { description: 'x'.repeat(20_000) }),
    request('/api/users', 'POST', { name: 'x'.repeat(20_000), email: 'new@example.test', password: 'long-password-123', roleId: 'recruiter' }),
  ];
  for (const item of cases) {
    const response = await handleTeamReadRoute(item, h);
    assert.equal(response.status, 413);
  }
  assert.deepEqual(h.writes, []);
  assert.equal(h.data.roles.length, 2);
  assert.equal(h.data.users.length, 1);
});

test('does not commit a user mutation when the atomic user/audit RPC fails', async () => {
  const h = harness();
  h.stores.replaceUsersWithAudit = async () => { throw new Error('audit append failed'); };
  const response = await handleTeamReadRoute(request('/api/users', 'POST', {
    name: 'New Recruiter', email: 'new@example.test', password: 'long-password-123', roleId: 'recruiter',
  }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.users, [owner]);
  assert.deepEqual(h.data['audit-events'], []);
});

test('does not commit a role mutation when the atomic role/audit RPC fails', async () => {
  const h = harness();
  const before = structuredClone(h.data.roles);
  h.stores.replaceRolesWithAudit = async () => { throw new Error('audit append failed'); };
  const response = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'Account Executive', modules: ['Dashboard'] }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.roles, before);
  assert.deepEqual(h.data['audit-events'], []);
});

test('role updates use optimistic atomic persistence and return conflict without mutation', async () => {
  const h = harness();
  h.stores.replaceRolesWithAudit = async () => ({ saved: false, reason: 'conflict' });
  const response = await handleTeamReadRoute(request('/api/roles/recruiter', 'PATCH', { name: 'Senior Recruiter' }), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.roles.find((role) => role.id === 'recruiter').name, 'Recruiter');
  assert.deepEqual(h.data['audit-events'], []);
});


test('unsupported audit methods return a native 405 without reading or writing the audit store', async () => {
  const h = harness();
  let auditReads = 0;
  const readStore = h.stores.readStore;
  h.stores.readStore = async (key) => {
    if (key === 'audit-events') auditReads += 1;
    return readStore(key);
  };
  const response = await handleTeamReadRoute(request('/api/audit', 'POST'), h);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
  assert.equal(auditReads, 0);
  assert.deepEqual(h.writes, []);
});


test('rejects non-boolean role permissions and invalid module payloads without persistence', async () => {
  const h = harness();
  const before = structuredClone(h.data.roles);
  const cases = [
    request('/api/roles', 'POST', { name: 'String Permission', modules: ['Candidates'], canEdit: 'false', canManageTeam: false }),
    request('/api/roles', 'POST', { name: 'String Team Permission', modules: ['Candidates'], canEdit: false, canManageTeam: 'false' }),
    request('/api/roles', 'POST', { name: 'Invalid Modules', modules: 'Candidates', canEdit: false, canManageTeam: false }),
    request('/api/roles', 'POST', { name: 'Unknown Module', modules: ['Candidates', 'Unknown'], canEdit: false, canManageTeam: false }),
    request('/api/roles/recruiter', 'PATCH', { canEdit: 'false' }),
    request('/api/roles/recruiter', 'PATCH', { canManageTeam: 'false' }),
  ];
  for (const item of cases) {
    const response = await handleTeamReadRoute(item, h);
    assert.equal(response.status, 400);
  }
  assert.deepEqual(h.data.roles, before);
  assert.deepEqual(h.data['audit-events'], []);
});

test('rejects string user active flags instead of coercing false to true', async () => {
  const member = { id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Recruiter', email: 'r@example.test', roleId: 'recruiter', isOwner: false, active: true };
  const h = harness({ users: [owner, member] });
  for (const active of ['false', 'true', 0, 1, null]) {
    const response = await handleTeamReadRoute(request('/api/users/' + member.id, 'PATCH', { active }), h);
    assert.equal(response.status, 400);
  }
  assert.equal(h.data.users.find((user) => user.id === member.id).active, true);
  assert.deepEqual(h.data['audit-events'], []);
  assert.deepEqual(h.membershipRevokedUsers, []);
});

test('legacy string false owner and role flags cannot access team administration or audit', async () => {
  const legacyRecruiter = { ...owner, roleId: 'recruiter', isOwner: 'false' };
  const legacyRoles = roles.map((role) => role.id === 'recruiter'
    ? { ...role, canEdit: 'false', canManageTeam: 'false' }
    : role);
  const h = harness({ actor: legacyRecruiter, users: [legacyRecruiter], initialRoles: legacyRoles });
  const users = await handleTeamReadRoute(request('/api/users'), h);
  const audit = await handleTeamReadRoute(request('/api/audit'), h);
  const rolesResponse = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'Injected Role', modules: [] }), h);
  assert.equal(users.status, 403);
  assert.equal(audit.status, 403);
  assert.equal(rolesResponse.status, 403);
  assert.deepEqual(h.writes, []);
});
