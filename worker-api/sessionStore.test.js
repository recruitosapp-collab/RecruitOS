import test from 'node:test'
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { createSessionRepository } from './sessionStore.js'

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-session-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
  cryptoImpl: webcrypto,
  now: () => new Date('2026-11-24T10:00:00.000Z'),
}
const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566'

test('creates a random bearer token but persists only its SHA-256 digest', async () => {
  let captured
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (_url, init) => { captured = { init, body: JSON.parse(init.body) }; return new Response(null, { status: 201 }) },
  })
  const session = await repository.create(userId)
  assert.equal(session.token.length, 43)
  assert.equal(captured.body.tenant_id, config.tenantId)
  assert.equal(captured.body.user_id, userId)
  assert.match(captured.body.token_hash, /^[a-f0-9]{64}$/)
  assert.notEqual(captured.body.token_hash, session.token)
  assert.equal(captured.body.expires_at, '2026-11-24T18:00:00.000Z')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
})

test('looks up only a live session inside the configured tenant', async () => {
  let requested
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url) => {
      requested = new URL(url)
      const tokenHash = requested.searchParams.get('token_hash').replace(/^eq\\./, '')
      return Response.json([{
        tenant_id: config.tenantId,
        token_hash: tokenHash,
        user_id: userId,
        expires_at: '2026-11-24T11:00:00.000Z',
      }])
    },
  })
  const session = await repository.get('a'.repeat(43))
  assert.deepEqual(session, { userId, expiresAt: Date.parse('2026-11-24T11:00:00.000Z') })
  assert.equal(requested.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
  assert.equal(requested.searchParams.get('select'), 'tenant_id,token_hash,user_id,expires_at')
  assert.equal(requested.searchParams.get('expires_at'), 'gt.2026-11-24T10:00:00.000Z')
  assert.match(requested.searchParams.get('token_hash'), /^eq\.[a-f0-9]{64}$/)
})

test('fails closed when Supabase returns a session from another tenant', async () => {
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url) => {
      const requested = new URL(url)
      return Response.json([{
        tenant_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        token_hash: requested.searchParams.get('token_hash').replace(/^eq\\./, ''),
        user_id: userId,
        expires_at: '2026-11-24T11:00:00.000Z',
      }])
    },
  })
  await assert.rejects(repository.get('a'.repeat(43)), /outside the requested tenant\\/session scope/)
})

test('fails closed when Supabase returns a different token digest in the selected tenant', async () => {
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async () => Response.json([{
      tenant_id: config.tenantId,
      token_hash: '0'.repeat(64),
      user_id: userId,
      expires_at: '2026-11-24T11:00:00.000Z',
    }]),
  })
  await assert.rejects(repository.get('a'.repeat(43)), /outside the requested tenant\\/session scope/)
})

test('rejects malformed user identities, invalid expiries and stale session rows', async () => {
  const invalidRows = [
    { user_id: 'not-a-uuid', expires_at: '2026-11-24T11:00:00.000Z' },
    { user_id: userId, expires_at: 'not-a-date' },
    { user_id: userId, expires_at: '2026-11-24T09:59:59.999Z' },
  ]
  for (const invalid of invalidRows) {
    const repository = createSessionRepository({
      ...config,
      fetchImpl: async (url) => {
        const requested = new URL(url)
        return Response.json([{
          tenant_id: config.tenantId,
          token_hash: requested.searchParams.get('token_hash').replace(/^eq\\./, ''),
          ...invalid,
        }])
      },
    })
    await assert.rejects(repository.get('a'.repeat(43)), /unexpected result/)
  }
})

test('normalizes uppercase tenant UUIDs before session reads and writes', async () => {
  const uppercaseTenant = config.tenantId.toUpperCase()
  const requests = []
  const repository = createSessionRepository({
    ...config,
    tenantId: uppercaseTenant,
    fetchImpl: async (url, init = {}) => {
      const target = new URL(url)
      requests.push({ target, init })
      if (init.method === 'POST') return new Response(null, { status: 201 })
      if (init.method === 'DELETE') return new Response(null, { status: 204 })
      return Response.json([{
        tenant_id: uppercaseTenant,
        token_hash: target.searchParams.get('token_hash').replace(/^eq\\./, ''),
        user_id: userId,
        expires_at: '2026-11-24T11:00:00.000Z',
      }])
    },
  })
  const created = await repository.create(userId)
  assert.equal(JSON.parse(requests[0].init.body).tenant_id, config.tenantId)
  assert.equal((await repository.get(created.token)).userId, userId)
  await repository.revoke(created.token)
  await repository.revokeUser(userId)
  assert.ok(requests.every(({ target }) => target.searchParams.get('tenant_id') === `eq.${config.tenantId}`))
})

test('returns null for malformed tokens or absent sessions', async () => {
  let calls = 0
  const repository = createSessionRepository({ ...config, fetchImpl: async () => { calls += 1; return Response.json([]) } })
  assert.equal(await repository.get('short'), null)
  assert.equal(calls, 0)
  assert.equal(await repository.get('b'.repeat(43)), null)
  assert.equal(calls, 1)
})

test('revokes a token or all sessions for one user without crossing tenants', async () => {
  const requests = []
  const repository = createSessionRepository({
    ...config,
    fetchImpl: async (url, init) => { requests.push({ url: new URL(url), init }); return new Response(null, { status: 204 }) },
  })
  await repository.revoke('c'.repeat(43))
  await repository.revokeUser(userId)
  assert.equal(requests[0].init.method, 'DELETE')
  assert.equal(requests[0].url.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
  assert.match(requests[0].url.searchParams.get('token_hash'), /^eq\.[a-f0-9]{64}$/)
  assert.equal(requests[1].url.searchParams.get('user_id'), `eq.${userId}`)
  assert.equal(requests[1].url.searchParams.get('tenant_id'), `eq.${config.tenantId}`)
})

test('rejects invalid configuration and never includes upstream bodies in errors', async () => {
  assert.throws(() => createSessionRepository({ ...config, tenantId: 'wrong' }), /tenant ID/)
  assert.throws(() => createSessionRepository({ ...config, serviceRoleKey: '' }), /service key/)
  assert.throws(() => createSessionRepository({ ...config, supabaseUrl: 'http://localhost:54321' }), /HTTPS project origin/)
  const repository = createSessionRepository({ ...config, fetchImpl: async () => new Response('sensitive details', { status: 500 }) })
  await assert.rejects(repository.get('d'.repeat(43)), (error) => {
    assert.match(error.message, /HTTP 500/)
    assert.equal(error.message.includes('sensitive details'), false)
    return true
  })
})

test('enforces a bounded session lifetime', async () => {
  const repository = createSessionRepository({ ...config, fetchImpl: async () => new Response(null, { status: 201 }) })
  await assert.rejects(repository.create(userId, 1000), /lifetime is invalid/)
  await assert.rejects(repository.create(userId, 31 * 24 * 60 * 60 * 1000), /lifetime is invalid/)
})
