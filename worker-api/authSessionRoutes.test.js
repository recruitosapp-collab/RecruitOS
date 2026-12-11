import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword } from './passwordAuth.js';
import { handleAuthSessionRoute } from './authSessionRoutes.js';

const owner = {
  id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  name: 'Workspace Owner',
  email: 'owner@example.test',
  roleId: 'owner',
  isOwner: true,
  active: true,
};
const roles = [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true }];

function request(path, method = 'GET', body, cookie = '', ip = '192.0.2.10') {
  return new Request(`https://recruitos.test${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), 'CF-Connecting-IP': ip },
    body: body ? JSON.stringify(body) : undefined,
  });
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
    stores: { readStore: async () => null },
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

test('native auth fails closed on missing users while setup status remains bootstrap-aware', async () => {
  const h = { sessions: {}, stores: { readStore: async () => null } };
  const status = await handleAuthSessionRoute(request('/api/auth/setup-status'), h);
  assert.equal(status.status, 200);
  assert.deepEqual(await status.json(), { setupRequired: true });
  const login = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'a@b.com', password: 'pw' }), h);
  assert.equal(login.status, 503);
  assert.equal((await login.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
  const session = await handleAuthSessionRoute(request('/api/auth/session', 'GET', undefined, 'recruitos_session=legacy-token'), h);
  assert.equal(session.status, 503);
  assert.equal((await session.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
});

test('native login rate-limits repeated failed attempts per source IP', async () => {
  const h = { stores: { readStore: async () => [] }, sessions: {} };
  let last;
  for (let i = 0; i < 8; i++) last = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'x@example.com', password: 'bad' }, '', '192.0.2.44'), h);
  assert.equal(last.status, 401);
  const limited = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'x@example.com', password: 'bad' }, '', '192.0.2.44'), h);
  assert.equal(limited.status, 429);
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

test('native first-owner setup commits owner, membership, audit and durable session before responding', async () => {
  let createdUser;
  let createdAuditEvent;
  let createdSession;
  let auditStoreTouched = false;
  const preparedSession = {
    token: 'z'.repeat(43),
    tokenHash: 'a'.repeat(64),
    expiresAt: '2026-11-28T20:00:00.000Z',
  };
  const h = {
    setupToken: 'correct-secret',
    now: () => Date.parse('2026-11-28T12:00:00.000Z'),
    stores: {
      readStore: async (key) => {
        if (key === 'audit-events') auditStoreTouched = true;
        return key === 'users' ? null : key === 'roles' ? roles : [];
      },
      writeStore: async () => { auditStoreTouched = true; throw new Error('audit must be part of the bootstrap transaction'); },
      bootstrapOwner: async (user, event, session) => {
        createdUser = user;
        createdAuditEvent = event;
        createdSession = session;
        return { created: true, users: [user], sessionCreated: true };
      },
    },
    sessions: { prepare: async (ttl) => { assert.equal(ttl, 8 * 60 * 60 * 1000); return preparedSession; } },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'NEW@EXAMPLE.TEST', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.user.email, 'new@example.test');
  assert.equal(body.user.isOwner, true);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('set-cookie'), /z{43}/);
  assert.equal(createdUser.roleId, 'owner');
  assert.equal(createdUser.passwordHash.length, 128);
  assert.deepEqual(createdSession, preparedSession);
  assert.equal(createdAuditEvent.actorId, createdUser.id);
  assert.equal(createdAuditEvent.actorName, createdUser.name);
  assert.equal(createdAuditEvent.action, 'initialized');
  assert.equal(createdAuditEvent.entityType, 'WorkspaceOwner');
  assert.equal(createdAuditEvent.entityId, createdUser.id);
  assert.deepEqual(createdAuditEvent.changedFields, ['account', 'owner_role']);
  assert.equal(createdAuditEvent.at, '2026-11-28T12:00:00.000Z');
  assert.equal(auditStoreTouched, false);
});

test('does not commit an owner or session when the atomic owner-plus-audit-session RPC fails', async () => {
  let bootstrapCalled = false;
  const h = {
    setupToken: 'correct-secret',
    stores: {
      readStore: async (key) => key === 'users' ? [] : roles,
      bootstrapOwner: async () => { bootstrapCalled = true; throw new Error('database transaction failed'); },
    },
    sessions: { prepare: async () => ({ token: 'x'.repeat(43), tokenHash: 'b'.repeat(64), expiresAt: '2026-11-28T20:00:00.000Z' }) },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'new@example.test', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 503);
  assert.equal(bootstrapCalled, true);
});

test('native first-owner setup rejects a concurrent winner without creating the prepared session', async () => {
  let bootstrapSession;
  const h = {
    setupToken: 'correct-secret',
    stores: {
      readStore: async (key) => key === 'users' ? [] : roles,
      bootstrapOwner: async (user, event, session) => {
        bootstrapSession = session;
        return { created: false, reason: 'already_initialized', users: [{ id: owner.id }] };
      },
    },
    sessions: { prepare: async () => ({ token: 'x'.repeat(43), tokenHash: 'c'.repeat(64), expiresAt: '2026-11-28T20:00:00.000Z' }) },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'new@example.test', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 409);
  assert.match(bootstrapSession.tokenHash, /^[a-f0-9]{64}$/);
});

test('rejects cross-origin requests to Worker-native authentication endpoints', async () => {
  const response = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/setup-status', {
    headers: { Origin: 'https://attacker.example' },
  }), { sessions: {}, stores: { readStore: async () => [] } });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: 'Origin is not allowed.' });
});


test('session response does not coerce legacy string permission flags into owner capabilities', async () => {
  const legacyUser = { ...owner, isOwner: 'false', roleId: 'recruiter' };
  const legacyRoles = [{ id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: 'false', canManageTeam: 'false' }];
  const response = await handleAuthSessionRoute(request('/api/auth/session', 'GET', undefined, 'recruitos_session=legacy-token'), {
    now: () => 1000,
    sessions: { get: async () => ({ userId: legacyUser.id, expiresAt: 2000 }) },
    stores: { readStore: async (key) => key === 'users' ? [legacyUser] : legacyRoles },
  });
  assert.equal(response.status, 200);
  const user = (await response.json()).user;
  assert.equal(user.isOwner, false);
  assert.equal(user.permissions.canEdit, false);
  assert.equal(user.permissions.canManageTeam, false);
});


test('does not return an owner cookie when the atomic RPC does not confirm session persistence', async () => {
  const h = {
    setupToken: 'correct-secret',
    stores: {
      readStore: async (key) => key === 'users' ? [] : roles,
      bootstrapOwner: async (user) => ({ created: true, users: [user], sessionCreated: false }),
    },
    sessions: { prepare: async () => ({ token: 'x'.repeat(43), tokenHash: 'f'.repeat(64), expiresAt: '2026-11-28T20:00:00.000Z' }) },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'new@example.test', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('set-cookie'), null);
});

test('does not call owner bootstrap when secure session preparation fails', async () => {
  let bootstrapCalled = false;
  const h = {
    setupToken: 'correct-secret',
    stores: {
      readStore: async (key) => key === 'users' ? [] : roles,
      bootstrapOwner: async () => { bootstrapCalled = true; return { created: true, sessionCreated: true, users: [] }; },
    },
    sessions: { prepare: async () => { throw new Error('WebCrypto unavailable'); } },
  };
  const response = await handleAuthSessionRoute(request('/api/auth/setup', 'POST', {
    setupToken: 'correct-secret', name: 'New Owner', email: 'new@example.test', password: 'long-password-123',
  }), h);
  assert.equal(response.status, 503);
  assert.equal(bootstrapCalled, false);
});
