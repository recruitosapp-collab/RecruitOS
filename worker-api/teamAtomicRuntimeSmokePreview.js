import { handleTeamReadRoute } from './teamReadRoutes.js';

const owner = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Synthetic Owner',
  email: 'owner@recruitos-smoke.invalid',
  roleId: 'owner',
  isOwner: true,
  active: true,
};
const recruiter = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Synthetic Recruiter',
  email: 'recruiter@recruitos-smoke.invalid',
  roleId: 'recruiter',
  isOwner: false,
  active: true,
};
const initialRoles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false, builtIn: true },
];
const token = 'synthetic-session-token-for-worker-smoke-0001';

function makeHarness() {
  const data = { users: [owner], roles: structuredClone(initialRoles), settings: {}, 'audit-events': [] };
  const membershipRevokedUsers = [];
  let sessionUserId = owner.id;
  let sessionRevokeCalls = 0;
  let forceRoleConflict = false;
  let failRoleAudit = false;
  const stores = {
    async readStore(key) { return structuredClone(data[key] ?? null); },
    async replaceUsersWithAudit(expected, next, events) {
      if (JSON.stringify(data.users) !== JSON.stringify(expected)) return { saved: false, reason: 'conflict' };
      for (const previous of expected) {
        const updated = next.find((user) => user.id === previous.id);
        if (previous.active === true && (!updated || updated.active !== true)) membershipRevokedUsers.push(previous.id);
      }
      data.users = structuredClone(next);
      data['audit-events'] = [...data['audit-events'], ...structuredClone(events)];
      return { saved: true };
    },
    async replaceRolesWithAudit(expected, next, events) {
      if (forceRoleConflict) { forceRoleConflict = false; return { saved: false, reason: 'conflict' }; }
      if (failRoleAudit) throw new Error('synthetic atomic audit failure');
      if (JSON.stringify(data.roles) !== JSON.stringify(expected)) return { saved: false, reason: 'conflict' };
      data.roles = structuredClone(next);
      data['audit-events'] = [...data['audit-events'], ...structuredClone(events)];
      return { saved: true };
    },
  };
  const sessions = {
    async get(value) {
      if (value !== token) return null;
      return { userId: sessionUserId, expiresAt: Date.now() + 60_000 };
    },
    async revoke() {},
    async revokeUser() { sessionRevokeCalls += 1; },
  };
  return {
    data, stores, sessions, membershipRevokedUsers,
    setActor(id) { sessionUserId = id; },
    setRoleConflict(value) { forceRoleConflict = value; },
    setRoleAuditFailure(value) { failRoleAudit = value; },
    get sessionRevokeCalls() { return sessionRevokeCalls; },
  };
}

function request(path, method = 'GET', body, authenticated = true) {
  const headers = {};
  if (authenticated) headers.Cookie = 'recruitos_session=' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return new Request('https://recruitos-smoke.invalid' + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export default {
  async fetch(request) {
    if (new URL(request.url).pathname !== '/__smoke') {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }
    const h = makeHarness();
    const scenarios = [];
    async function check(name, run) {
      try { scenarios.push({ name, passed: (await run()) === true }); }
      catch (error) { scenarios.push({ name, passed: false, error: String(error?.message || error).slice(0, 160) }); }
    }

    await check('owner role create commits role and audit together', async () => {
      const response = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'Account Executive', modules: ['Dashboard'], canEdit: true }), h);
      return response.status === 201 && h.data.roles.some((role) => role.name === 'Account Executive')
        && h.data['audit-events'].length === 1 && h.data['audit-events'][0].entityType === 'Role';
    });

    await check('user create uses Worker-compatible scrypt and atomic audit adapter', async () => {
      const response = await handleTeamReadRoute(request('/api/users', 'POST', {
        name: 'Synthetic Member', email: 'member@recruitos-smoke.invalid',
        password: 'Synthetic-Password-123', roleId: 'recruiter',
      }), h);
      const saved = h.data.users.find((user) => user.email === 'member@recruitos-smoke.invalid');
      return response.status === 201 && Boolean(saved?.passwordHash?.match(/^[a-f0-9]{128}$/i))
        && h.data['audit-events'].length === 2;
    });

    await check('membership disable triggers session revocation inside atomic adapter', async () => {
      h.data.users.push(recruiter);
      const response = await handleTeamReadRoute(request('/api/users/' + recruiter.id, 'PATCH', { active: false }), h);
      return response.status === 200 && h.data.users.find((user) => user.id === recruiter.id)?.active === false
        && h.membershipRevokedUsers.includes(recruiter.id) && h.sessionRevokeCalls === 0
        && h.data['audit-events'].length === 3;
    });

    await check('role optimistic conflict returns 409 without mutating role snapshot', async () => {
      const before = JSON.stringify(h.data.roles);
      h.setRoleConflict(true);
      const response = await handleTeamReadRoute(request('/api/roles/recruiter', 'PATCH', { name: 'Senior Recruiter' }), h);
      return response.status === 409 && JSON.stringify(h.data.roles) === before;
    });

    await check('audit failure returns 503 without partially changing roles', async () => {
      const beforeRoles = JSON.stringify(h.data.roles);
      const beforeAudit = JSON.stringify(h.data['audit-events']);
      h.setRoleAuditFailure(true);
      const response = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'Rollback Probe', modules: ['Dashboard'] }), h);
      return response.status === 503 && JSON.stringify(h.data.roles) === beforeRoles
        && JSON.stringify(h.data['audit-events']) === beforeAudit;
    });

    await check('non-owner cannot mutate role definitions', async () => {
      const nonOwner = { id: '33333333-3333-4333-8333-333333333333', name: 'Synthetic Non-owner', email: 'nonowner@recruitos-smoke.invalid', roleId: 'recruiter', isOwner: false, active: true };
      h.data.users.push(nonOwner);
      h.setActor(nonOwner.id);
      const response = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'Denied Role', modules: [] }), h);
      return response.status === 403;
    });

    await check('unauthenticated team request is rejected', async () => {
      const response = await handleTeamReadRoute(request('/api/roles', 'GET', undefined, false), h);
      return response.status === 401;
    });

    await check('oversized role JSON is rejected before persistence', async () => {
      h.setActor(owner.id);
      const response = await handleTeamReadRoute(request('/api/roles', 'POST', { name: 'x'.repeat(20_000), modules: [] }), h);
      return response.status === 413;
    });

    const passed = scenarios.filter((item) => item.passed).length;
    return Response.json({
      service: 'recruitos-team-atomic-runtime-smoke',
      runtime: 'cloudflare-workers',
      status: passed === scenarios.length ? 'ok' : 'failed',
      passed,
      total: scenarios.length,
      scenarios,
      persistence: 'synthetic in-memory RPC contract; no Supabase binding or database mutation',
    }, { status: passed === scenarios.length ? 200 : 500, headers: { 'Cache-Control': 'no-store' } });
  },
};
