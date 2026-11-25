import test from 'node:test'
import assert from 'node:assert/strict'
import { createCloudStoreRepository, readCloudStore, writeCloudStore, storeKeyForFile } from './cloudStore.js'
import { runWithTenant, currentTenantId } from './tenantContext.js'

const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'

function mockSupabase() {
  const calls = []
  return {
    calls,
    from(table) {
      const filters = {}
      const query = {
        select() { return query },
        eq(key, value) { filters[key] = value; return query },
        async maybeSingle() {
          calls.push({ operation: 'read', table, filters: { ...filters } })
          return { data: { payload: { tenantId: filters.tenant_id, storeKey: filters.store_key } }, error: null }
        },
        async upsert(row, options) {
          calls.push({ operation: 'write', table, row, options })
          return { error: null }
        },
      }
      return query
    },
  }
}

test('cloud store reads and writes fail closed without request-scoped tenant context', async () => {
  await assert.rejects(() => readCloudStore('/tmp/workspace.json'), /Tenant context is missing/)
  await assert.rejects(() => writeCloudStore('/tmp/workspace.json', { clients: [] }), /Tenant context is missing/)
})

test('cloud store resolves the tenant separately for every concurrent read and write', async () => {
  const db = mockSupabase()
  const repository = createCloudStoreRepository({ client: db })

  const [resultA, resultB] = await Promise.all([
    runWithTenant(tenantA, async () => {
      await new Promise(resolve => setTimeout(resolve, 8))
      const read = await repository.readStore('/tmp/workspace.json')
      await new Promise(resolve => setTimeout(resolve, 2))
      await repository.writeStore('/tmp/workspace.json', { owner: 'tenant-a' })
      return read
    }),
    runWithTenant(tenantB, async () => {
      await new Promise(resolve => setTimeout(resolve, 1))
      const read = await repository.readStore('/tmp/workspace.json')
      await new Promise(resolve => setTimeout(resolve, 8))
      await repository.writeStore('/tmp/workspace.json', { owner: 'tenant-b' })
      return read
    }),
  ])

  assert.deepEqual(resultA, { tenantId: tenantA, storeKey: 'workspace' })
  assert.deepEqual(resultB, { tenantId: tenantB, storeKey: 'workspace' })
  assert.deepEqual(db.calls.filter(call => call.operation === 'read').map(call => call.filters.tenant_id).sort(), [tenantA, tenantB].sort())
  assert.deepEqual(db.calls.filter(call => call.operation === 'write').map(call => call.row.tenant_id).sort(), [tenantA, tenantB].sort())
  assert.equal(db.calls.every(call => call.table === 'workspace_stores'), true)
  assert.equal(currentTenantId(), null)
})

test('cloud store rejects an invalid tenant context before issuing a database request', async () => {
  const db = mockSupabase()
  const repository = createCloudStoreRepository({ client: db, resolveTenantId: () => 'not-a-tenant-uuid' })
  await assert.rejects(() => repository.readStore('/tmp/workspace.json'), /Tenant context is missing or invalid/)
  await assert.rejects(() => repository.writeStore('/tmp/workspace.json', {}), /Tenant context is missing or invalid/)
  assert.equal(db.calls.length, 0)
})

test('cloud store accepts only the known persistence files', () => {
  assert.equal(storeKeyForFile('/tmp/workspace.json'), 'workspace')
  assert.throws(() => storeKeyForFile('/tmp/unknown.json'), /Unknown RecruitOS persistence store/)
})
