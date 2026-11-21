import test from 'node:test'
import assert from 'node:assert/strict'
import { createSession, revokeSession, revokeUserSessions, resolveSessionUser } from './sessionLifecycle.js'

const digestToken = token => token
const user = { id: 'user-1', active: true }
const inactiveUser = { id: 'user-2', active: false }

test('session creation persists and rolls back if persistence fails', async () => {
  const sessions = new Map()
  let persisted = 0
  const token = await createSession({ user, sessions, digestToken, ttlMs: 60_000, persist: async () => { persisted += 1 } })
  assert.equal(typeof token, 'string')
  assert.equal(token.length > 20, true)
  assert.equal(persisted, 1)
  assert.equal(resolveSessionUser({ token, sessions, digestToken, users: [user], persist: async () => {} }), user)

  const failedSessions = new Map()
  await assert.rejects(createSession({ user, sessions: failedSessions, digestToken, ttlMs: 60_000, persist: async () => { throw new Error('disk unavailable') } }), /disk unavailable/)
  assert.equal(failedSessions.size, 0)
})

test('session revocation affects only the requested token and persists once', async () => {
  const sessions = new Map([['token-1', { userId: user.id, expiresAt: Date.now() + 60_000 }], ['token-2', { userId: user.id, expiresAt: Date.now() + 60_000 }]])
  let persisted = 0
  assert.equal(await revokeSession({ token: 'token-1', sessions, digestToken, persist: async () => { persisted += 1 } }), true)
  assert.equal(sessions.has('token-1'), false)
  assert.equal(sessions.has('token-2'), true)
  assert.equal(persisted, 1)
  assert.equal(await revokeSession({ token: 'missing', sessions, digestToken, persist: async () => { persisted += 1 } }), false)
  assert.equal(persisted, 1)
})

test('user-wide session revocation removes only that user sessions', () => {
  const sessions = new Map([
    ['one', { userId: user.id, expiresAt: Date.now() + 60_000 }],
    ['two', { userId: user.id, expiresAt: Date.now() + 60_000 }],
    ['other', { userId: inactiveUser.id, expiresAt: Date.now() + 60_000 }],
  ])
  assert.equal(revokeUserSessions({ userId: user.id, sessions }), true)
  assert.deepEqual([...sessions.keys()], ['other'])
  assert.equal(revokeUserSessions({ userId: 'not-found', sessions }), false)
})

test('session resolution rejects expired sessions and inactive users', () => {
  const sessions = new Map([
    ['expired', { userId: user.id, expiresAt: Date.now() - 1 }],
    ['inactive', { userId: inactiveUser.id, expiresAt: Date.now() + 60_000 }],
  ])
  assert.equal(resolveSessionUser({ token: 'expired', sessions, digestToken, users: [user], persist: async () => {} }), null)
  assert.equal(resolveSessionUser({ token: 'inactive', sessions, digestToken, users: [inactiveUser], persist: async () => {} }), null)
  assert.equal(sessions.has('expired'), false)
})
