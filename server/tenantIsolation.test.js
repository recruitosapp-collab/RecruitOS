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
