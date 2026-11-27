import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword } from './passwordAuth.js';
import { handleAuthSessionRoute as handleAuthSessionRouteImpl } from './authSessionRoutes.js';

const owner = {
  id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  name: 'Workspace Owner',
  email: 'owner@example.test',
  roleId: 'owner',
  isOwner: true,
  active: true,
};
const roles = [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true }];
const tenantA = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const tenantB = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';

function request(path, method = 'GET', body, cookie = '', ip = '192.0.2.10') {
  return new Request(`https://recruitos.test${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), 'CF-Connecting-IP': ip },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function handleAuthSessionRoute(requestValue, options = {}) {
  return handleAuthSessionRouteImpl(requestValue, { tenantId: tenantA, ...options });
}

test('returns setup status from tenant user store', async () => {
  const response = await handleAuthSessionRoute(request('/api/auth/setup-status'), {
    sessions: {}, stores: { readStore: async (key) => { assert.equal(key, 'users'); return [] } },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { setupRequired: true });
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('returns the active user for a valid durable session and preserves public permissions shape', async () => {
  const response = await handleAuthSessionRoute(request('/api/auth/session', 'GET', undefined, 'other=x; recruitos_session=opaque-token'), {
    now: () => 1000,
    sessions: { get: async (token) => { assert.equal(token, 'opaque-token'); return { userId: owner.id, expiresAt: 2000 } } },
    stores: { readStore: async (key) => key === 'users' ? [owner] : roles },
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { user: {
    id: owner.id, name: owner.name, email: owner.email, role: 'Agency Owner', roleId: 'owner',
    isOwner: true, reportsToId: null,
    permissions: { modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true },
  } });
});

test('rejects missing, expired and inactive-user sessions', async () => {
  const noCookie = await handleAuthSessionRoute(request('/api/auth/session'), { sessions: {}, stores: {} });
  assert.equal(noCookie.status, 401);

  const expired = await handleAuthSessionRoute(request('/api/auth/session', 'GET', undefined, 'recruitos_session=expired-token'), {
    now: () => 2000,
    sessions: { get: async () => ({ userId: owner.id, expiresAt: 1999 }) },
    stores: { readStore: async (key) => key === 'users' ? [owner] : roles },
  });
  assert.equal(expired.status, 401);
  assert.match(expired.headers.get('set-cookie'), /Max-Age=0/);

  let revoked = false;
  const inactive = await handleAuthSessionRoute(request('/api/auth/session', 'GET', undefined, 'recruitos_session=inactive-token'), {
    now: () => 2000,
    sessions: { get: async () => ({ userId: owner.id, expiresAt: 3000 }), revoke: async () => { revoked = true } },
    stores: { readStore: async (key) => key === 'users' ? [{ ...owner, active: false }] : roles },
  });
  assert.equal(inactive.status, 401);
  assert.equal(revoked, true);
});

test('logout revokes the cookie token and clears it securely', async () => {
  let revoked;
  const response = await handleAuthSessionRoute(request('/api/auth/logout', 'POST', undefined, 'recruitos_session=logout-token'), {
    sessions: { revoke: async (token) => { revoked = token } },
    stores: { readStore: async () => [owner] },
  });
  assert.equal(response.status, 200);
  assert.equal(revoked, 'logout-token');
  assert.deepEqual(await response.json(), { ok: true });
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('set-cookie'), /Secure/);
  assert.match(response.headers.get('set-cookie'), /SameSite=Strict/);
});

test('returns a safe 503 when tenant stores are unavailable and ignores unsupported routes', async () => {
  const failed = await handleAuthSessionRoute(request('/api/auth/setup-status'), {
    sessions: {}, stores: { readStore: async () => { throw new Error('sensitive') } },
  });
  assert.equal(failed.status, 503);
  assert.doesNotMatch(await failed.text(), /sensitive/);
  const ignored = await handleAuthSessionRoute(request('/api/auth/unsupported', 'POST'), { sessions: {}, stores: {} });
  assert.equal(ignored, null);
});

test('native login verifies legacy RecruitOS password records and issues durable session cookie', async () => {
  const account = { ...owner, ...await hashPassword('correct horse battery staple') };
  const calls = [];
  const response = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: account.email, password: 'correct horse battery staple' }), {
    stores: { readStore: async (key) => key === 'users' ? [account] : roles },
    sessions: { create: async (userId, ttl) => { calls.push({ userId, ttl }); return { token: 'x'.repeat(43) }; } },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.email, account.email);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('set-cookie'), /Secure/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].userId, account.id);
});

test('native login rejects wrong password and unknown account uniformly', async () => {
  const account = { ...owner, ...await hashPassword('correct horse battery staple') };
  const h = { stores: { readStore: async (key) => key === 'users' ? [account] : roles }, sessions: { create: async () => assert.fail('must not create a session') } };
  const wrong = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: account.email, password: 'wrong password' }, '', '192.0.2.21'), h);
  const unknown = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'missing@example.com', password: 'wrong password' }, '', '192.0.2.22'), h);
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await wrong.json(), await unknown.json());
});

test('Cloudflare auth treats a missing tenant user store as a fresh workspace, not a legacy API fallback', async () => {
  const h = { sessions: {}, stores: { readStore: async () => null } };
  const setupStatus = await handleAuthSessionRoute(request('/api/auth/setup-status'), h);
  assert.equal(setupStatus.status, 200);
  assert.deepEqual(await setupStatus.json(), { setupRequired: true });
  const login = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'a@b.com', password: 'pw' }), h);
  assert.equal(login.status, 401);
  const session = await handleAuthSessionRoute(request('/api/auth/session', 'GET', undefined, 'recruitos_session=legacy-token'), h);
  assert.equal(session.status, 401);
  const logout = await handleAuthSessionRoute(request('/api/auth/logout', 'POST'), h);
  assert.equal(logout.status, 200);
});

test('requires tenant context for native auth routes but ignores unsupported routes', async () => {
  const missing = await handleAuthSessionRouteImpl(request('/api/auth/setup-status'), {
    sessions: {}, stores: { readStore: async () => [] },
  });
  assert.equal(missing.status, 503);
  assert.deepEqual(await missing.json(), {
    error: 'Authentication tenant context is unavailable.',
    code: 'TENANT_CONTEXT_UNAVAILABLE',
  });
  const unsupported = await handleAuthSessionRouteImpl(request('/api/auth/unsupported', 'POST'), { sessions: {}, stores: {} });
  assert.equal(unsupported, null);
});

test('native login rate-limits repeated failed attempts per tenant and source IP', async () => {
  const h = { stores: { readStore: async () => [] }, sessions: {} };
  const ip = '192.0.2.44';
  const attempt = (tenantId) => handleAuthSessionRoute(
    request('/api/auth/login', 'POST', { email: 'x@example.com', password: 'bad' }, '', ip),
    { ...h, tenantId },
  );
  for (let i = 0; i < 8; i++) assert.equal((await attempt(tenantA)).status, 401);
  assert.equal((await attempt(tenantA)).status, 429);
  // The same source IP remains independent in another agency.
  for (let i = 0; i < 8; i++) assert.equal((await attempt(tenantB.toUpperCase())).status, 401);
  assert.equal((await attempt(tenantB)).status, 429);
  assert.equal((await attempt(tenantA)).status, 429);
});

test('a successful login clears only its own tenant and source-IP throttle bucket', async () => {
  const account = { ...owner, ...await hashPassword('correct horse battery staple') };
  const h = {
    stores: { readStore: async (key) => key === 'users' ? [account] : roles },
    sessions: { create: async () => ({ token: 's'.repeat(43) }) },
  };
  const ip = '192.0.2.45';
  const attempt = (tenantId, password) => handleAuthSessionRoute(
    request('/api/auth/login', 'POST', { email: account.email, password }, '', ip),
    { ...h, tenantId },
  );
  for (let i = 0; i < 7; i++) {
    assert.equal((await attempt(tenantA, 'wrong password')).status, 401);
    assert.equal((await attempt(tenantB, 'wrong password')).status, 401);
  }
  assert.equal((await attempt(tenantB, 'correct horse battery staple')).status, 200);
  assert.equal((await attempt(tenantA, 'wrong password')).status, 401);
  assert.equal((await attempt(tenantA, 'wrong password')).status, 429);
  assert.equal((await attempt(tenantB, 'wrong password')).status, 401);
});

test('native first-owner setup requires the configured setup token and validates the account', async () => {
  const h = { stores: { readStore: async () => [] }, sessions: {} };
  const missing = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', { name: 'Owner', email: 'owner@example.test', password: 'long-password-123' }), { ...h, setupToken: '' });
  assert.equal(missing.status, 503);
  const invalid = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', { setupToken: 'wrong', name: 'Owner', email: 'owner@example.test', password: 'long-password-123' }), { ...h, setupToken: 'correct-secret' });
  assert.equal(invalid.status, 403);
  const badEmail = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', { setupToken: 'correct-secret', name: 'Owner', email: 'not-an-email', password: 'long-password-123' }), { ...h, setupToken: 'correct-secret' });
  assert.equal(badEmail.status, 400);
});

test('native first-owner setup atomically creates owner, membership and durable session', async () => {
  let createdUser;
  let createdSession;
  const h = {
    setupToken: 'correct-secret',
    stores: {
      readStore: async (key) => key === 'users' ? [] : key === 'roles' ? roles : [],
      writeStore: async (key, value) => { assert.equal(key, 'audit-events'); assert.equal(value.at(-1).entityType, 'WorkspaceOwner'); },
      bootstrapOwner: async (user) => { createdUser = user; return { created: true, users: [user] }; },
    },
    sessions: { create: async (userId, ttl) => { createdSession = { userId, ttl }; return { token: 'z'.repeat(43) }; } },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'NEW@EXAMPLE.TEST', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.user.email, 'new@example.test');
  assert.equal(body.user.isOwner, true);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.equal(createdUser.roleId, 'owner');
  assert.equal(createdUser.passwordHash.length, 128);
  assert.deepEqual(createdSession, { userId: createdUser.id, ttl: 8 * 60 * 60 * 1000 });
});

test('native first-owner setup rejects a concurrent winner without issuing a session', async () => {
  let sessionCreated = false;
  const h = {
    setupToken: 'correct-secret',
    stores: {
      readStore: async (key) => key === 'users' ? [] : roles,
      bootstrapOwner: async () => ({ created: false, reason: 'already_initialized', users: [{ id: owner.id }] }),
    },
    sessions: { create: async () => { sessionCreated = true; return { token: 'x'.repeat(43) }; } },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'new@example.test', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 409);
  assert.equal(sessionCreated, false);
});

test('rejects cross-origin requests to Worker-native authentication endpoints', async () => {
  const response = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/setup-status', {
    headers: { Origin: 'https://attacker.example' },
  }), { sessions: {}, stores: { readStore: async () => [] } });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Origin is not allowed.' });
});

test('first-owner setup seeds the same built-in role catalogue as the legacy API', async () => {
  const data = { users: [], roles: null, 'audit-events': [] };
  let createdUser;
  const h = {
    setupToken: 'correct-secret',
    stores: {
      readStore: async (key) => data[key] ?? null,
      writeStore: async (key, value) => { data[key] = value; },
      bootstrapOwner: async (user) => { createdUser = user; data.users = [user]; return { created: true, users: [user] }; },
    },
    sessions: { create: async () => ({ token: 'z'.repeat(43) }) },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'new@example.test', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 201);
  assert.equal(data.roles.length, 9);
  assert.equal(data.roles[0].id, 'owner');
  assert.equal(data.roles[0].modules.includes('AI Assistant'), true);
  assert.equal(data.roles[1].id, 'super-admin');
  assert.equal(createdUser.roleId, 'owner');
});

test('native login seeds default roles for an existing user store without role definitions', async () => {
  const account = { ...owner, ...await hashPassword('correct horse battery staple') };
  let savedRoles;
  const response = await handleAuthSessionRoute(request('/api/auth/login', 'POST', {
    email: account.email, password: 'correct horse battery staple',
  }), {
    stores: {
      readStore: async (key) => key === 'users' ? [account] : null,
      writeStore: async (key, value) => { assert.equal(key, 'roles'); savedRoles = value; },
    },
    sessions: { create: async () => ({ token: 'z'.repeat(43) }) },
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.user.role, 'Agency Owner');
  assert.equal(body.user.permissions.modules.includes('AI Assistant'), true);
  assert.equal(savedRoles.length, 9);
});
