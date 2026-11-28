import { handleTeamReadRoute } from './teamReadRoutes.js';

const owner = {
  id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  name: 'Owner',
  email: 'owner@example.test',
  roleId: 'owner',
  isOwner: true,
  active: true,
};
const member = {
  id: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
  name: 'Recruiter',
  email: 'recruiter@example.test',
  roleId: 'recruiter',
  isOwner: false,
  active: true,
};
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true, builtIn: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false, builtIn: true },
];
const token = 'synthetic-preview-session-token';

function makeRequest(path, method, body) {
  return new Request('https://recruitos-preview.invalid' + path, {
    method,
    headers: {
      Cookie: 'recruitos_session=' + token,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function makeHarness(users = [owner, member]) {
  const data = { users: structuredClone(users), roles: structuredClone(roles), settings: {}, 'audit-events': [] };
  const writes = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { writes.push({ key, value }); data[key] = value; },
    async replaceUsersWithAudit(expected, next, events) {
      writes.push({ key: 'users+audit' });
      data.users = next;
      data['audit-events'].push(...events);
      return { saved: true };
    },
    async replaceRolesWithAudit(expected, next, events) {
      writes.push({ key: 'roles+audit' });
      data.roles = next;
      data['audit-events'].push(...events);
      return { saved: true };
    },
  };
  const sessions = {
    async get(value) {
      return value === token ? { userId: owner.id, expiresAt: Date.now() + 60_000 } : null;
    },
    async revoke() {},
  };
  return { data, writes, stores, sessions };
}

export async function runSmoke() {
  const results = [];
  async function check(name, run) {
    try {
      const result = await run();
      results.push({ name, passed: result === true });
    } catch (error) {
      results.push({ name, passed: false, error: String(error?.message || error) });
    }
  }

  const roleCases = [
    ['role-create-canEdit-string-false', '/api/roles', 'POST', { name: 'Bad Edit', modules: ['Candidates'], canEdit: 'false' }],
    ['role-create-canManageTeam-string-false', '/api/roles', 'POST', { name: 'Bad Team', modules: ['Candidates'], canManageTeam: 'false' }],
    ['role-create-modules-not-array', '/api/roles', 'POST', { name: 'Bad Modules', modules: 'Candidates' }],
    ['role-create-unknown-module', '/api/roles', 'POST', { name: 'Unknown Module', modules: ['Candidates', 'Unknown'] }],
    ['role-patch-canEdit-string-false', '/api/roles/recruiter', 'PATCH', { canEdit: 'false' }],
    ['role-patch-canManageTeam-string-false', '/api/roles/recruiter', 'PATCH', { canManageTeam: 'false' }],
  ];
  for (const [name, path, method, body] of roleCases) {
    await check(name, async () => {
      const h = makeHarness();
      const before = JSON.stringify(h.data.roles);
      const response = await handleTeamReadRoute(makeRequest(path, method, body), h);
      return response.status === 400
        && JSON.stringify(h.data.roles) === before
        && h.data['audit-events'].length === 0
        && h.writes.length === 0;
    });
  }

  for (const active of ['false', 'true', 0, 1, null]) {
    await check('user-patch-active-rejects-' + String(active), async () => {
      const h = makeHarness();
      const before = JSON.stringify(h.data.users);
      const response = await handleTeamReadRoute(makeRequest('/api/users/' + member.id, 'PATCH', { active }), h);
      return response.status === 400
        && JSON.stringify(h.data.users) === before
        && h.data['audit-events'].length === 0
        && h.writes.length === 0;
    });
  }

  return {
    suite: 'RECRUITOS_TEAM_STRICT_JSON_TYPES',
    passed: results.filter((item) => item.passed).length,
    total: results.length,
    noPersistenceWrites: results.every((item) => item.passed),
    results,
  };
}

export default {
  async fetch(request) {
    if (new URL(request.url).pathname !== '/__smoke') {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }
    const result = await runSmoke();
    return Response.json(result, {
      status: result.passed === result.total ? 200 : 500,
      headers: { 'Cache-Control': 'no-store' },
    });
  },
  async scheduled() {
    const result = await runSmoke();
    console.log('RECRUITOS_TEAM_STRICT_JSON_TYPES', JSON.stringify(result));
  },
};
