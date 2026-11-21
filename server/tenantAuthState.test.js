import test from 'node:test'
import assert from 'node:assert/strict'
import { runWithTenantAuthState, currentTenantAuthState, clearAllTenantAuthStateForTests, createTenantAuthStateProxy, replaceTenantAuthStateValue } from './tenantAuthState.js'

const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'

test('tenant auth state keeps users, sessions, roles and login attempts isolated', async () => {
  clearAllTenantAuthStateForTests()
  const stateA = { users: [{ id: 'user-a' }], sessions: new Map([['token-a', { userId: 'user-a' }]]), roles: [{ id: 'role-a' }], loginAttempts: new Map([['ip-a', 1]]) }
  const stateB = { users: [{ id: 'user-b' }], sessions: new Map([['token-b', { userId: 'user-b' }]]), roles: [{ id: 'role-b' }], loginAttempts: new Map([['ip-b', 2]]) }
  const seen = await Promise.all([
    runWithTenantAuthState(tenantA, stateA, async () => { await new Promise(resolve => setTimeout(resolve, 10)); return currentTenantAuthState() }),
    runWithTenantAuthState(tenantB, stateB, async () => { await new Promise(resolve => setTimeout(resolve, 1)); return currentTenantAuthState() }),
  ])
  assert.equal(seen[0].users[0].id, 'user-a')
  assert.equal(seen[0].sessions.get('token-a').userId, 'user-a')
  assert.equal(seen[0].roles[0].id, 'role-a')
  assert.equal(seen[0].loginAttempts.get('ip-a'), 1)
  assert.equal(seen[1].users[0].id, 'user-b')
  assert.equal(seen[1].sessions.get('token-b').userId, 'user-b')
  assert.equal(seen[1].roles[0].id, 'role-b')
  assert.equal(seen[1].loginAttempts.get('ip-b'), 2)
  assert.notEqual(seen[0], seen[1])
})

test('tenant auth state cannot be accessed outside a tenant context', () => {
  clearAllTenantAuthStateForTests()
  assert.throws(() => currentTenantAuthState(), /outside a tenant context/)
})


test('legacy references resolve to tenant-local arrays and maps inside request context', async () => {
  clearAllTenantAuthStateForTests()
  const fallback = { users: [{ id: 'legacy' }], sessions: new Map([['legacy-session', { userId: 'legacy' }]]), roles: [{ id: 'legacy-role' }], loginAttempts: new Map() }
  const users = createTenantAuthStateProxy('users', fallback.users)
  const sessions = createTenantAuthStateProxy('sessions', fallback.sessions)
  const roles = createTenantAuthStateProxy('roles', fallback.roles)
  const loginAttempts = createTenantAuthStateProxy('loginAttempts', fallback.loginAttempts)
  const tenantSeed = { users: [{ id: 'tenant' }], sessions: new Map([['tenant-session', { userId: 'tenant' }]]), roles: [{ id: 'tenant-role' }], loginAttempts: new Map([['tenant-ip', 1]]) }
  await runWithTenantAuthState(tenantA, tenantSeed, async () => {
    assert.equal(users[0].id, 'tenant')
    assert.equal(sessions.get('tenant-session').userId, 'tenant')
    assert.equal(roles[0].id, 'tenant-role')
    assert.equal(loginAttempts.get('tenant-ip'), 1)
    users.push({ id: 'added' })
    sessions.set('added-session', { userId: 'added' })
    replaceTenantAuthStateValue('roles', [{ id: 'replacement' }], fallback)
    assert.equal(roles[0].id, 'replacement')
  })
  assert.equal(users[0].id, 'legacy')
  assert.equal(sessions.get('legacy-session').userId, 'legacy')
  assert.equal(roles[0].id, 'legacy-role')
  assert.equal(fallback.roles[0].id, 'legacy-role')
  assert.equal(tenantSeed.users.length, 2)
  assert.equal(tenantSeed.sessions.has('added-session'), true)
})


test('Map auth-state proxies preserve Map methods when resolving through fallback state objects', () => {
  const fallback = { sessions: new Map([['session-1', { userId: 'user-1' }]]), loginAttempts: new Map([['ip-1', { count: 1 }]]) }
  const sessions = createTenantAuthStateProxy('sessions', fallback)
  const loginAttempts = createTenantAuthStateProxy('loginAttempts', fallback)
  assert.equal(sessions.size, 1)
  assert.deepEqual([...sessions.entries()], [['session-1', { userId: 'user-1' }]])
  sessions.set('session-2', { userId: 'user-2' })
  assert.equal(sessions.get('session-2').userId, 'user-2')
  assert.equal(loginAttempts.get('ip-1').count, 1)
})

test('tenant auth state refreshes durable seed between requests for the same tenant', async () => {
  clearAllTenantAuthStateForTests()
  await runWithTenantAuthState(tenantA, { users: [{ id: 'old-user' }], sessions: new Map([['old-session', { userId: 'old-user' }]]), roles: [{ id: 'old-role' }], loginAttempts: new Map() }, async () => {})
  const refreshed = await runWithTenantAuthState(tenantA, { users: [{ id: 'new-user' }], sessions: new Map([['new-session', { userId: 'new-user' }]]), roles: [{ id: 'new-role' }], loginAttempts: new Map() }, async () => currentTenantAuthState())
  assert.equal(refreshed.users[0].id, 'new-user')
  assert.equal(refreshed.sessions.has('old-session'), false)
  assert.equal(refreshed.sessions.has('new-session'), true)
  assert.equal(refreshed.roles[0].id, 'new-role')
})

test('overlapping same-tenant auth contexts share stable state without blocking', async () => {
  clearAllTenantAuthStateForTests()
  let active = 0
  let maximumActive = 0
  const results = await Promise.all([
    runWithTenantAuthState(tenantA, { users: [{ id: 'first' }], sessions: new Map(), roles: [], loginAttempts: new Map() }, async () => {
      active += 1
      maximumActive = Math.max(maximumActive, active)
      await new Promise(resolve => setTimeout(resolve, 10))
      const id = currentTenantAuthState().users[0].id
      active -= 1
      return id
    }),
    runWithTenantAuthState(tenantA, { users: [{ id: 'second' }], sessions: new Map(), roles: [], loginAttempts: new Map() }, async () => {
      active += 1
      maximumActive = Math.max(maximumActive, active)
      await new Promise(resolve => setTimeout(resolve, 1))
      const id = currentTenantAuthState().users[0].id
      active -= 1
      return id
    }),
  ])
  assert.deepEqual(results, ['first', 'first'])
  assert.equal(maximumActive, 2)
})

test('nested same-tenant auth context reuses the active state without deadlocking', async () => {
  clearAllTenantAuthStateForTests()
  const result = await runWithTenantAuthState(tenantA, { users: [{ id: 'outer' }], sessions: new Map(), roles: [], loginAttempts: new Map() }, async () => {
    return runWithTenantAuthState(tenantA, { users: [{ id: 'ignored-inner-seed' }], sessions: new Map(), roles: [], loginAttempts: new Map() }, async () => currentTenantAuthState().users[0].id)
  })
  assert.equal(result, 'outer')
})

test('concurrent first tenant requests wait for durable auth state initialization', async () => {
  clearAllTenantAuthStateForTests()
  let loaderCalls = 0
  const loader = async () => {
    loaderCalls += 1
    await new Promise(resolve => setTimeout(resolve, 15))
    return { users: [{ id: 'loaded-user' }], sessions: new Map(), roles: [], loginAttempts: new Map() }
  }
  const outcomes = await Promise.all([
    runWithTenantAuthState(tenantA, loader, async () => currentTenantAuthState().users[0]?.id),
    runWithTenantAuthState(tenantA, loader, async () => currentTenantAuthState().users[0]?.id),
  ])
  assert.deepEqual(outcomes, ['loaded-user', 'loaded-user'])
  assert.equal(loaderCalls, 1)
})