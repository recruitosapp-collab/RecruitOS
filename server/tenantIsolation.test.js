import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveRequestTenant } from './tenantIsolation.js'

test('tenant context always comes from server configuration', () => {
  assert.deepEqual(resolveRequestTenant({ headers: {} }, 'server-tenant'), {
    tenantId: 'server-tenant', error: null,
  })
  assert.deepEqual(resolveRequestTenant({ headers: { 'x-tenant-id': 'server-tenant' } }, 'server-tenant'), {
    tenantId: 'server-tenant', error: null,
  })
})

test('rejects a client attempt to select another tenant', () => {
  assert.deepEqual(resolveRequestTenant({ headers: { 'x-tenant-id': 'attacker-tenant' } }, 'server-tenant'), {
    tenantId: 'server-tenant', error: 'Tenant context cannot be changed by the client.',
  })
})

test('ignores empty tenant header and handles missing configured tenant safely', () => {
  assert.deepEqual(resolveRequestTenant({ headers: { 'x-tenant-id': '  ' } }, 'server-tenant'), {
    tenantId: 'server-tenant', error: null,
  })
  assert.deepEqual(resolveRequestTenant({ headers: {} }, ''), { tenantId: '', error: null })
})

test('production tenant binding requires an explicit valid UUID and never uses the development default', async () => {
  const { resolveConfiguredTenantId } = await import('./tenantIsolation.js')
  const defaultTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  assert.throws(() => resolveConfiguredTenantId('', { nodeEnv: 'production', defaultTenantId }), /explicitly configured/)
  assert.throws(() => resolveConfiguredTenantId('not-a-uuid', { nodeEnv: 'production', defaultTenantId }), /explicitly configured/)
  assert.equal(resolveConfiguredTenantId('00000000-0000-4000-8000-000000000020', { nodeEnv: 'production', defaultTenantId }), '00000000-0000-4000-8000-000000000020')
})

test('development may use its local fixture tenant when no tenant is configured', async () => {
  const { resolveConfiguredTenantId } = await import('./tenantIsolation.js')
  const defaultTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  assert.equal(resolveConfiguredTenantId('', { nodeEnv: 'development', defaultTenantId }), defaultTenantId)
  assert.equal(resolveConfiguredTenantId('00000000-0000-4000-8000-000000000020', { nodeEnv: 'development', defaultTenantId }), '00000000-0000-4000-8000-000000000020')
})

test('every cloud-backed non-production process also requires an explicit tenant UUID', async () => {
  const { resolveConfiguredTenantId } = await import('./tenantIsolation.js')
  const defaultTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
  assert.throws(() => resolveConfiguredTenantId('', { nodeEnv: 'staging', defaultTenantId, requireExplicit: true }), /Cloud-backed or production/)
  assert.equal(resolveConfiguredTenantId('00000000-0000-4000-8000-000000000020', { nodeEnv: 'staging', defaultTenantId, requireExplicit: true }), '00000000-0000-4000-8000-000000000020')
})
