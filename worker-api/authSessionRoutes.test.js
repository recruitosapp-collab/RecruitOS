import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword } from './passwordAuth.js';
import { handleAuthSessionRoute } from './authSessionRoutes.js';

const user = async () => ({ id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Workspace Owner', email: 'owner@example.com', roleId: 'owner', isOwner: true, active: true, ...await hashPassword('correct horse battery staple') });
function request(path, method = 'GET', body, cookie = '', ip = '192.0.2.10') {
  return new Request(`https://recruitos.example${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), 'CF-Connecting-IP': ip }, body: body ? JSON.stringify(body) : undefined });
}
function harness({ users, roles = [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard'], canEdit: true, canManageTeam: true }] }) {
  const stored = { users, roles };
  const calls = { created: [], revoked: [] };
  const stores = { async readStore(key) { return stored[key] ?? null; } };
  const sessions = {
    async create(userId, ttl) { calls.created.push({ userId, ttl }); return { token: 'x'.repeat(43), expiresAt: Date.now() + ttl }; },
    async get(token) { return token === 'x'.repeat(43) ? { userId: stored.users[0].id, expiresAt: Date.now() + 60_000 } : null; },
    async revoke(token) { calls.revoked.push(token); },
  };
  return { stored, calls, stores, sessions };
}

test('native login verifies legacy RecruitOS password records and issues durable session cookie', async () => {
  const account = await user();
  const h = harness({ users: [account] });
  const response = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: account.email, password: 'correct horse battery staple' }), h);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).user.email, account.email);
  assert.match(response.headers.get('set-cookie'), /HttpOnly/);
  assert.match(response.headers.get('set-cookie'), /Secure/);
  assert.equal(h.calls.created.length, 1);
  assert.equal(h.calls.created[0].userId, account.id);
});

test('native login rejects wrong password and unknown account uniformly', async () => {
  const account = await user();
  const h = harness({ users: [account] });
  const wrong = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: account.email, password: 'wrong password' }), h);
  const unknown = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'missing@example.com', password: 'wrong password' }), h);
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await wrong.json(), await unknown.json());
  assert.equal(h.calls.created.length, 0);
});

test('native auth routes fall back to the legacy API until the user store is migrated', async () => {
  const h = harness({ users: null });
  assert.equal(await handleAuthSessionRoute(request('/api/auth/setup-status'), h), null);
  assert.equal(await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'a@b.com', password: 'pw' }), h), null);
  assert.equal(await handleAuthSessionRoute(request('/api/auth/session', 'GET', undefined, 'recruitos_session=legacy-token'), h), null);
  assert.equal(await handleAuthSessionRoute(request('/api/auth/logout', 'POST'), h), null);
});

test('native login rate-limits repeated failed attempts per source IP', async () => {
  const h = harness({ users: [] });
  let last;
  for (let i = 0; i < 8; i++) last = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'x@example.com', password: 'bad' }, '', '192.0.2.44'), h);
  assert.equal(last.status, 401);
  const limited = await handleAuthSessionRoute(request('/api/auth/login', 'POST', { email: 'x@example.com', password: 'bad' }), h);
  assert.equal(limited.status, 429);
});

test('setup status remains accurate for a migrated empty workspace', async () => {
  const h = harness({ users: [] });
  const response = await handleAuthSessionRoute(request('/api/auth/setup-status'), h);
  assert.deepEqual(await response.json(), { setupRequired: true });
});
