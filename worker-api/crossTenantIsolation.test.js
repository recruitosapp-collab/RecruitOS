import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { createTenantStoreRepository } from './tenantStore.js'
import { createSessionRepository } from './sessionStore.js'

const TENANT_A = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const TENANT_B = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43'
const USER_A = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566'
const USER_B = 'a2c5e3d0-5b2a-4d4e-8f10-112233445566'
const NOW = new Date('2026-11-26T08:00:00.000Z')

// Deterministic entropy intentionally makes the two test tenants receive the
// same bearer token. The database key is (tenant_id, token_hash), so this is a
// useful collision test for tenant scoping rather than a production RNG model.
const fixedCrypto = {
  subtle: webcrypto.subtle,
  getRandomValues(bytes) {
    bytes.fill(7)
    return bytes
  },
}

function eqValue(url, key) {
  return String(url.searchParams.get(key) || '').replace(/^(?:eq|gt)\./, '')
}

/**
 * A small PostgREST contract double shared by two independently configured
 * repositories. It stores records by tenant_id and applies the explicit
 * tenant filters sent by each repository. This verifies adapter isolation;
 * it does not replace the separate PostgreSQL/RLS staging test.
 */
function createTenantAwarePostgrest() {
  const stores = new Map()
  const sessions = []

  return async function fetchImpl(input, init = {}) {
    const url = new URL(input)
    const method = init.method || 'GET'

    if (url.pathname === '/rest/v1/workspace_stores') {
      if (method === 'GET') {
        const tenantId = eqValue(url, 'tenant_id')
        const storeKey = eqValue(url, 'store_key')
        const payload = stores.get(`${tenantId}:${storeKey}`)
        return Response.json(payload === undefined ? [] : [{ payload }])
      }

      if (method === 'POST') {
        const rows = JSON.parse(init.body)
        if (!Array.isArray(rows)) return Response.json({ error: 'Expected row array.' }, { status: 400 })
        for (const row of rows) stores.set(`${row.tenant_id}:${row.store_key}`, row.payload)
        return new Response(null, { status: 204 })
      }
    }

    if (url.pathname === '/rest/v1/recruitos_sessions') {
      if (method === 'POST') {
        sessions.push(JSON.parse(init.body))
        return new Response(null, { status: 201 })
      }

      if (method === 'GET') {
        const tenantId = eqValue(url, 'tenant_id')
        const tokenHash = eqValue(url, 'token_hash')
        const expiresAfter = Date.parse(eqValue(url, 'expires_at'))
        const rows = sessions.filter((row) => row.tenant_id === tenantId
          && row.token_hash === tokenHash
          && Date.parse(row.expires_at) > expiresAfter)
        return Response.json(rows.map((row) => ({ user_id: row.user_id, expires_at: row.expires_at })))
      }

      if (method === 'DELETE') {
        const tenantId = eqValue(url, 'tenant_id')
        const tokenHash = url.searchParams.has('token_hash') ? eqValue(url, 'token_hash') : null
        const userId = url.searchParams.has('user_id') ? eqValue(url, 'user_id') : null
        for (let index = sessions.length - 1; index >= 0; index--) {
          const row = sessions[index]
          if (row.tenant_id === tenantId
            && (!tokenHash || row.token_hash === tokenHash)
            && (!userId || row.user_id === userId)) sessions.splice(index, 1)
        }
        return new Response(null, { status: 204 })
      }
    }

    throw new Error(`Unexpected test PostgREST request: ${method} ${url.pathname}`)
  }
}

function storeRepository(tenantId, fetchImpl) {
  return createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId,
    fetchImpl,
    now: () => NOW,
  })
}

function sessionRepository(tenantId, fetchImpl) {
  return createSessionRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'server-only-test-secret',
    tenantId,
    fetchImpl,
    cryptoImpl: fixedCrypto,
    now: () => NOW,
  })
}

test('concurrent workspace store reads and writes remain isolated between two tenants', async () => {
  const fetchImpl = createTenantAwarePostgrest()
  const tenantA = storeRepository(TENANT_A, fetchImpl)
  const tenantB = storeRepository(TENANT_B, fetchImpl)

  await Promise.all([
    tenantA.writeStore('workspace', { marker: 'tenant-a-only', candidates: [{ id: 'candidate-a' }] }),
    tenantB.writeStore('workspace', { marker: 'tenant-b-only', candidates: [{ id: 'candidate-b' }] }),
  ])

  const [workspaceA, workspaceB] = await Promise.all([
    tenantA.readStore('workspace'),
    tenantB.readStore('workspace'),
  ])

  assert.deepEqual(workspaceA, { marker: 'tenant-a-only', candidates: [{ id: 'candidate-a' }] })
  assert.deepEqual(workspaceB, { marker: 'tenant-b-only', candidates: [{ id: 'candidate-b' }] })
  assert.notDeepEqual(workspaceA, workspaceB)
})

test('identical session digests in different tenants cannot read or revoke one another', async () => {
  const fetchImpl = createTenantAwarePostgrest()
  const tenantA = sessionRepository(TENANT_A, fetchImpl)
  const tenantB = sessionRepository(TENANT_B, fetchImpl)

  const [sessionA, sessionB] = await Promise.all([
    tenantA.create(USER_A),
    tenantB.create(USER_B),
  ])

  assert.equal(sessionA.token, sessionB.token)
  assert.deepEqual(await tenantA.get(sessionA.token), {
    userId: USER_A,
    expiresAt: Date.parse(sessionA.expiresAt),
  })
  assert.deepEqual(await tenantB.get(sessionB.token), {
    userId: USER_B,
    expiresAt: Date.parse(sessionB.expiresAt),
  })

  await tenantB.revoke(sessionB.token)

  assert.equal(await tenantB.get(sessionB.token), null)
  assert.deepEqual(await tenantA.get(sessionA.token), {
    userId: USER_A,
    expiresAt: Date.parse(sessionA.expiresAt),
  })
})
