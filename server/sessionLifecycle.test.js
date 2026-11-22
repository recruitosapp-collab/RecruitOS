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
  assert.equal(await resolveSessionUser({ token, sessions, digestToken, users: [user], persist: async () => {} }), user)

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
  const revoked = revokeUserSessions({ userId: user.id, sessions })
  assert.equal(revoked.changed, true)
  assert.equal(revoked.revokedDigests.length, 2)
  assert.deepEqual([...sessions.keys()], ['other'])
  assert.deepEqual(revokeUserSessions({ userId: 'not-found', sessions }), { changed: false, revokedDigests: [] })
})

test('session resolution rejects expired sessions and inactive users', async () => {
  const sessions = new Map([
    ['expired', { userId: user.id, expiresAt: Date.now() - 1 }],
    ['inactive', { userId: inactiveUser.id, expiresAt: Date.now() + 60_000 }],
  ])
  assert.equal(await resolveSessionUser({ token: 'expired', sessions, digestToken, users: [user], persist: async () => {} }), null)
  assert.equal(await resolveSessionUser({ token: 'inactive', sessions, digestToken, users: [inactiveUser], persist: async () => {} }), null)
  assert.equal(sessions.has('expired'), false)
})


test('durable session loader refreshes cache and rejects missing durable sessions', async () => {
  const sessions = new Map()
  let loads = 0
  const durableSession = { userId: user.id, expiresAt: Date.now() + 60_000 }
  const resolved = await resolveSessionUser({
    token: 'durable-token',
    sessions,
    digestToken,
    users: [user],
    persist: async () => {},
    load: async (digest) => { loads += 1; assert.equal(digest, 'durable-token'); return durableSession },
  })
  assert.equal(resolved, user)
  assert.equal(sessions.get('durable-token'), durableSession)
  assert.equal(loads, 1)

  const absent = await resolveSessionUser({
    token: 'revoked-token',
    sessions,
    digestToken,
    users: [user],
    persist: async () => {},
    load: async () => null,
  })
  assert.equal(absent, null)
  assert.equal(sessions.has('revoked-token'), false)
})

test('durable create and revoke pass operation metadata to repository', async () => {
  const sessions = new Map()
  const operations = []
  const token = await createSession({ user, sessions, digestToken, ttlMs: 60_000, persist: async (...args) => operations.push(args) })
  assert.equal(operations[0][0], token)
  assert.equal(operations[0][2], 'upsert')
  assert.equal(operations[0][1].userId, user.id)
  await revokeSession({ token, sessions, digestToken, persist: async (...args) => operations.push(args) })
  assert.equal(operations[1][0], token)
  assert.equal(operations[1][2], 'delete')
})

test('durable revocation is attempted when token is absent from local cache', async () => {
  const sessions = new Map()
  let deleted = 0
  const result = await revokeSession({
    token: 'uncached-token',
    sessions,
    digestToken,
    durable: true,
    persist: async (digest, session, operation) => {
      assert.equal(digest, 'uncached-token')
      assert.equal(session, null)
      assert.equal(operation, 'delete')
      deleted += 1
    },
  })
  assert.equal(result, false)
  assert.equal(deleted, 1)
})

test('two independent caches share durable sessions and observe cross-instance revocation', async () => {
  const cacheA = new Map()
  const cacheB = new Map()
  const durable = new Map()
  const persistA = async (digest, session, operation) => {
    if (operation === 'delete') durable.delete(digest)
    else durable.set(digest, { ...session })
  }
  const persistB = async (digest, session, operation) => {
    if (operation === 'delete') durable.delete(digest)
    else durable.set(digest, { ...session })
  }
  const token = await createSession({ user, sessions: cacheA, digestToken, ttlMs: 60_000, persist: persistA })
  const loadFromDurable = async digest => durable.get(digest) || null

  assert.equal(await resolveSessionUser({ token, sessions: cacheB, digestToken, users: [user], persist: persistB, load: loadFromDurable }), user)
  assert.equal(cacheB.size, 1)
  assert.equal(await revokeSession({ token, sessions: cacheA, digestToken, persist: persistA, durable: true }), true)
  assert.equal(durable.size, 0)

  // The second instance must re-check the durable repository and discard its stale cache.
  assert.equal(await resolveSessionUser({ token, sessions: cacheB, digestToken, users: [user], persist: persistB, load: loadFromDurable }), null)
  assert.equal(cacheB.size, 0)
})

test('simultaneous durable logins from separate instances do not overwrite each other', async () => {
  const cacheA = new Map()
  const cacheB = new Map()
  const durable = new Map()
  const persist = async (digest, session, operation) => {
    if (operation === 'delete') durable.delete(digest)
    else durable.set(digest, { ...session })
  }
  const [tokenA, tokenB] = await Promise.all([
    createSession({ user, sessions: cacheA, digestToken, ttlMs: 60_000, persist }),
    createSession({ user, sessions: cacheB, digestToken, ttlMs: 60_000, persist }),
  ])
  assert.notEqual(tokenA, tokenB)
  assert.equal(durable.size, 2)
  assert.equal(await resolveSessionUser({ token: tokenA, sessions: new Map(), digestToken, users: [user], persist, load: async digest => durable.get(digest) || null }), user)
  assert.equal(await resolveSessionUser({ token: tokenB, sessions: new Map(), digestToken, users: [user], persist, load: async digest => durable.get(digest) || null }), user)
})
