import test from 'node:test'
import assert from 'node:assert/strict'
import { currentTenantId, isValidTenantId, requireTenantId, runWithTenant } from './tenantContext.js'

const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'

test('validates tenant UUIDs', () => {
  assert.equal(isValidTenantId(tenantA), true)
  assert.equal(isValidTenantId('not-a-uuid'), false)
  assert.equal(isValidTenantId(null), false)
})

test('tenant context is isolated across async work', async () => {
  assert.equal(currentTenantId(), null)
  const results = await Promise.all([
    runWithTenant(tenantA, async () => { await new Promise(resolve => setImmediate(resolve)); return currentTenantId() }),
    runWithTenant(tenantB, async () => { await new Promise(resolve => setImmediate(resolve)); return currentTenantId() }),
  ])
  assert.deepEqual(results, [tenantA, tenantB])
  assert.equal(currentTenantId(), null)
})

test('requires context and rejects invalid tenant ids', () => {
  assert.throws(() => requireTenantId(), /Tenant context is missing/)
  assert.throws(() => runWithTenant('bad', () => {}), /valid tenant UUID/)
})
