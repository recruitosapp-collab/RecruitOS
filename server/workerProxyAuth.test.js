import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { verifyWorkerProxyAssertion } from './workerProxyAuth.js';

const secret = 'test-proxy-auth-secret-with-at-least-32-bytes';
const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const request = { method: 'POST', url: '/api/ai/generate?task=cv', headers: {} };

function signed(payload, key = secret) {
  const part = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return part + '.' + createHmac('sha256', key).update(part).digest('base64url');
}

function payload(overrides = {}) {
  return {
    version: 1, tenantId, method: 'POST', path: '/api/ai/generate?task=cv', expiresAt: 1_700_000_060,
    user: {
      id: 'user-1', name: 'Owner', email: 'owner@example.com', roleId: 'owner',
      isOwner: true, active: true, reportsToId: null,
      role: { id: 'owner', name: 'Agency Owner', modules: ['AI Assistant'], canEdit: true, canManageTeam: true },
    },
    ...overrides,
  };
}

test('accepts a valid tenant and request-bound Worker identity assertion', () => {
  request.headers['x-recruitos-worker-auth'] = signed(payload());
  const user = verifyWorkerProxyAssertion(request, { secret, tenantId, now: () => 1_700_000_000_000 });
  assert.equal(user.email, 'owner@example.com');
  assert.equal(user.__workerAuthenticated, undefined);
  assert.equal(user.__workerProxyAuthenticated, true);
  assert.deepEqual(user.__workerProxyRole.modules, ['AI Assistant']);
});

test('rejects tampered signatures, cross-tenant assertions, wrong routes and expired assertions', () => {
  request.headers['x-recruitos-worker-auth'] = signed(payload()) + 'x';
  assert.equal(verifyWorkerProxyAssertion(request, { secret, tenantId, now: () => 1_700_000_000_000 }), null);
  request.headers['x-recruitos-worker-auth'] = signed(payload({ tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }));
  assert.equal(verifyWorkerProxyAssertion(request, { secret, tenantId, now: () => 1_700_000_000_000 }), null);
  request.headers['x-recruitos-worker-auth'] = signed(payload({ path: '/api/roles' }));
  assert.equal(verifyWorkerProxyAssertion(request, { secret, tenantId, now: () => 1_700_000_000_000 }), null);
  request.headers['x-recruitos-worker-auth'] = signed(payload({ expiresAt: 1_699_999_999 }));
  assert.equal(verifyWorkerProxyAssertion(request, { secret, tenantId, now: () => 1_700_000_000_000 }), null);
});

test('rejects inactive users, malformed role data and short secrets', () => {
  request.headers['x-recruitos-worker-auth'] = signed(payload({ user: { ...payload().user, active: false } }));
  assert.equal(verifyWorkerProxyAssertion(request, { secret, tenantId, now: () => 1_700_000_000_000 }), null);
  request.headers['x-recruitos-worker-auth'] = signed(payload({ user: { ...payload().user, role: { id: 'owner', modules: 'all' } } }));
  assert.equal(verifyWorkerProxyAssertion(request, { secret, tenantId, now: () => 1_700_000_000_000 }), null);
  request.headers['x-recruitos-worker-auth'] = signed(payload());
  assert.equal(verifyWorkerProxyAssertion(request, { secret: 'short', tenantId, now: () => 1_700_000_000_000 }), null);
});
