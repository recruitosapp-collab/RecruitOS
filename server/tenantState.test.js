import test from 'node:test'
import assert from 'node:assert/strict'
import { createTenantStateRegistry } from './tenantState.js'
import { runWithTenant } from './tenantContext.js'

const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'

test('tenant registry creates independent mutable state per tenant', () => {
  const registry = createTenantStateRegistry({ users: [], roles: ['viewer'], sessions: new Map() })
  const a = registry.getForTenant(tenantA)
  const b = registry.getForTenant(tenantB)
  a.users.push({ id: 'user-a' })
  a.roles.push('owner')
  a.sessions.set('token-a', 'user-a')
  assert.deepEqual(b.users, [])
  assert.deepEqual(b.roles, ['viewer'])
  assert.equal(b.sessions.size, 0)
})

test('tenant registry resolves only the active request context', async () => {
  const registry = createTenantStateRegistry({ counter: 0 })
  await Promise.all([
    runWithTenant(tenantA, async () => { await new Promise(r => setTimeout(r, 10)); registry.get().counter++ }),
    runWithTenant(tenantB, async () => { registry.get().counter++ }),
  ])
  assert.equal(registry.getForTenant(tenantA).counter, 1)
  assert.equal(registry.getForTenant(tenantB).counter, 1)
})

test('tenant registry fails closed without a valid tenant', () => {
  const registry = createTenantStateRegistry({ users: [] })
  assert.throws(() => registry.get(), /valid tenant context/)
  assert.throws(() => registry.getForTenant('legacy'), /valid tenant context/)
})

test('clearing one tenant does not alter another tenant state', () => {
  const registry = createTenantStateRegistry({ list: [] })
  registry.getForTenant(tenantA).list.push('A')
  registry.getForTenant(tenantB).list.push('B')
  registry.clearTenant(tenantA)
  assert.deepEqual(registry.getForTenant(tenantA), { list: [] })
  assert.deepEqual(registry.getForTenant(tenantB), { list: ['B'] })
})
