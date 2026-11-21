import test from 'node:test'
import assert from 'node:assert/strict'
import { runWithTenantAuthState, currentTenantAuthState, clearAllTenantAuthStateForTests } from './tenantAuthState.js'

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
