import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createWorkerProxyAssertion } from './proxyAuth.js';

const token = 'native-session-token';
const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const owner = { id: 'user-1', name: 'Owner', email: 'owner@example.com', roleId: 'owner', isOwner: true, active: true };
const roles = [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'AI Assistant'], canEdit: true, canManageTeam: true }];

function request(cookie = 'recruitos_session=' + token) {
  return new Request('https://recruitos.test/api/ai/generate?task=cv', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' });
}

function harness({ users = [owner], session = { userId: owner.id, expiresAt: 1_700_000_100_000 } } = {}) {
  return {
    sessions: { async get(value) { assert.equal(value, token); return session; } },
    stores: { async readStore(key) { return key === 'users' ? users : roles; } },
  };
}

test('creates a signed assertion bound to tenant, method, path, user and role', async () => {
  const secret = 'test-proxy-auth-secret-with-at-least-32-bytes';
  const assertion = await createWorkerProxyAssertion(request(), {
    ...harness(), tenantId, secret, now: () => 1_700_000_000_000,
  });
  const [payloadPart, signaturePart] = assertion.split('.');
  const expected = createHmac('sha256', secret).update(payloadPart).digest();
  const actual = Buffer.from(signaturePart, 'base64url');
  assert.equal(actual.length, expected.length);
  assert.equal(timingSafeEqual(actual, expected), true);
  const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  assert.equal(payload.tenantId, tenantId);
  assert.equal(payload.method, 'POST');
  assert.equal(payload.path, '/api/ai/generate?task=cv');
  assert.equal(payload.user.email, owner.email);
  assert.equal(payload.user.role.modules.includes('AI Assistant'), true);
  assert.equal(payload.expiresAt, 1_700_000_060);
});

test('does not create an assertion for missing, expired or inactive sessions', async () => {
  const base = harness();
  assert.equal(await createWorkerProxyAssertion(request(''), { ...base, tenantId, secret: 'x'.repeat(32) }), null);
  assert.equal(await createWorkerProxyAssertion(request(), { ...harness({ session: { userId: owner.id, expiresAt: 1 } }), tenantId, secret: 'x'.repeat(32), now: () => 2 }), null);
  assert.equal(await createWorkerProxyAssertion(request(), { ...harness({ users: [{ ...owner, active: false }] }), tenantId, secret: 'x'.repeat(32), now: () => 1_700_000_000_000 }), null);
});

test('falls back when tenant user store has not been migrated and rejects short secrets', async () => {
  const h = harness();
  h.stores.readStore = async () => null;
  assert.equal(await createWorkerProxyAssertion(request(), { ...h, tenantId, secret: 'x'.repeat(32) }), null);
  await assert.rejects(createWorkerProxyAssertion(request(), { ...harness(), tenantId, secret: 'short' }), /at least 32 bytes/);
});

test('proxy bridge seeds default roles before signing a migrated owner identity', async () => {
  const h = harness();
  let saved;
  h.stores.readStore = async (key) => key === 'users' ? [owner] : null;
  h.stores.writeStore = async (key, value) => { assert.equal(key, 'roles'); saved = value; };
  const assertion = await createWorkerProxyAssertion(request(), {
    ...h, tenantId, secret: 'test-proxy-auth-secret-with-at-least-32-bytes', now: () => 1_700_000_000_000,
  });
  assert.ok(assertion);
  assert.equal(saved[0].id, 'owner');
  assert.equal(saved[0].modules.includes('AI Assistant'), true);
});
