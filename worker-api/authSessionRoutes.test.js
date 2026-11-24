import test from 'node:test'
import assert from 'node:assert/strict'
import { handleAuthSessionRoute } from './authSessionRoutes.js'

const owner = {
  id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  name: 'Workspace Owner',
  email: 'owner@example.test',
  roleId: 'owner',
  isOwner: true,
  active: true,
}
const roles = [{ id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true }]

test('returns setup status from tenant user store', async () => {
  const response = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/setup-status'), {
    sessions: {},
    stores: { readStore: async (key) => { assert.equal(key, 'users'); return [] } },
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { setupRequired: true })
  assert.equal(response.headers.get('cache-control'), 'no-store')
})

test('returns the active user for a valid durable session and preserves public permissions shape', async () => {
  const response = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/session', {
    headers: { Cookie: 'other=x; recruitos_session=opaque-token' },
  }), {
    now: () => 1000,
    sessions: { get: async (token) => { assert.equal(token, 'opaque-token'); return { userId: owner.id, expiresAt: 2000 } } },
    stores: { readStore: async (key) => key === 'users' ? [owner] : roles },
  })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    user: {
      id: owner.id,
      name: owner.name,
      email: owner.email,
      role: 'Agency Owner',
      roleId: 'owner',
      isOwner: true,
      reportsToId: null,
      permissions: { modules: ['Dashboard', 'Candidates'], canEdit: true, canManageTeam: true },
    },
  })
})

test('rejects missing, expired and inactive-user sessions', async () => {
  const noCookie = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/session'), {
    sessions: {}, stores: {},
  })
  assert.equal(noCookie.status, 401)

  const expired = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/session', {
    headers: { Cookie: 'recruitos_session=expired-token' },
  }), {
    now: () => 2000,
    sessions: { get: async () => ({ userId: owner.id, expiresAt: 1999 }) },
    stores: {},
  })
  assert.equal(expired.status, 401)
  assert.match(expired.headers.get('set-cookie'), /Max-Age=0/)

  let revoked = false
  const inactive = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/session', {
    headers: { Cookie: 'recruitos_session=inactive-token' },
  }), {
    now: () => 2000,
    sessions: { get: async () => ({ userId: owner.id, expiresAt: 3000 }), revoke: async () => { revoked = true } },
    stores: { readStore: async (key) => key === 'users' ? [{ ...owner, active: false }] : roles },
  })
  assert.equal(inactive.status, 401)
  assert.equal(revoked, true)
})

test('logout revokes the cookie token and clears it securely', async () => {
  let revoked
  const response = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/logout', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=logout-token' },
  }), {
    sessions: { revoke: async (token) => { revoked = token } },
    stores: {},
  })
  assert.equal(response.status, 200)
  assert.equal(revoked, 'logout-token')
  assert.deepEqual(await response.json(), { ok: true })
  assert.match(response.headers.get('set-cookie'), /HttpOnly/)
  assert.match(response.headers.get('set-cookie'), /Secure/)
  assert.match(response.headers.get('set-cookie'), /SameSite=Strict/)
})

test('returns a safe 503 when tenant stores are unavailable and ignores unsupported routes', async () => {
  const failed = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/setup-status'), {
    sessions: {}, stores: { readStore: async () => { throw new Error('sensitive') } },
  })
  assert.equal(failed.status, 503)
  assert.doesNotMatch(await failed.text(), /sensitive/)
  const ignored = await handleAuthSessionRoute(new Request('https://recruitos.test/api/auth/login', { method: 'POST' }), {
    sessions: {}, stores: {},
  })
  assert.equal(ignored, null)
})
