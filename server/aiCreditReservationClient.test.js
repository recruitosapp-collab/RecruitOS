import test from 'node:test'
import assert from 'node:assert/strict'
import { createAiCreditReservationClient } from './aiCreditReservationClient.js'

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const actorId = '123e4567-e89b-42d3-a456-426614174001'
const generationId = '123e4567-e89b-42d3-a456-426614174000'
const snapshotId = '323e4567-e89b-42d3-a456-426614174000'
const reservationId = 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab'
const snapshot = {
  available: true, snapshotId, planId: 'agency-os', planVersion: 'agency-os:3',
  includedCredits: null, priorUsageCredits: 0, enforcementEnabled: false,
}

function makeClient(handler) {
  const calls = []
  const client = createAiCreditReservationClient({
    tenantId,
    rpc: async (name, payload) => {
      calls.push({ name, payload })
      return handler(name, payload)
    },
  })
  return { client, calls }
}

test('reads immutable entitlement snapshot before versioned reservation and preserves unlimited credits', async () => {
  const { client, calls } = makeClient((name) => name === 'recruitos_get_ai_credit_snapshot'
    ? { data: snapshot, error: null }
    : { data: { allowed: true, duplicate: false, status: 'reserved', reservationId, bucket: 'unmetered', check: { limit: null, used: null, remaining: null } }, error: null })
  const result = await client.reserve({ month: '2026-12', task: 'jd', generationId, actorId })
  assert.equal(result.allowed, true)
  assert.equal(result.bucket, 'unmetered')
  assert.deepEqual(calls.map((call) => call.name), ['recruitos_get_ai_credit_snapshot', 'recruitos_ai_credit_reserve_versioned'])
  assert.equal(calls[0].payload.p_tenant_id, tenantId)
  assert.equal(calls[0].payload.p_actor_id, actorId)
  assert.equal(calls[0].payload.p_generation_id, generationId)
  assert.equal(calls[1].payload.p_tenant_id, tenantId)
  assert.equal(calls[1].payload.p_snapshot_id, snapshotId)
  assert.equal('p_included_credits' in calls[1].payload, false)
  assert.equal('p_enforcement_enabled' in calls[1].payload, false)
})

test('blocked reservation is explicit and does not fall back to local credit calculations', async () => {
  const { client, calls } = makeClient((name) => name === 'recruitos_get_ai_credit_snapshot'
    ? { data: { ...snapshot, includedCredits: 10, enforcementEnabled: true }, error: null }
    : { data: { allowed: false, duplicate: false, reason: 'AI credits exhausted', check: { limit: 10, used: 10, remaining: 0 } }, error: null })
  const result = await client.reserve({ month: '2026-12', task: 'cv', generationId, actorId })
  assert.equal(result.allowed, false)
  assert.equal(result.blocked, true)
  assert.equal(result.duplicate, false)
  assert.equal(calls.length, 2)
})

test('duplicate reservation is surfaced before any model provider call', async () => {
  const { client } = makeClient((name) => name === 'recruitos_get_ai_credit_snapshot'
    ? { data: snapshot, error: null }
    : { data: { allowed: false, duplicate: true, status: 'committed', reason: 'already committed' }, error: null })
  const result = await client.reserve({ month: '2026-12', task: 'match', generationId, actorId })
  assert.equal(result.duplicate, true)
  assert.equal(result.status, 'committed')
})

test('snapshot unavailable prevents reservation RPC', async () => {
  const { client, calls } = makeClient(() => ({ data: { available: false, reason: 'SUBSCRIPTION_NOT_PROVISIONED' }, error: null }))
  await assert.rejects(() => client.reserve({ month: '2026-12', task: 'cv', generationId, actorId }))
  assert.deepEqual(calls.map((call) => call.name), ['recruitos_get_ai_credit_snapshot'])
})

test('versioned settlement pins tenant and handles success and release', async () => {
  const { client, calls } = makeClient((name, payload) => ({
    data: { allowed: true, duplicate: false, status: payload.p_outcome === 'success' ? 'committed' : 'released' },
    error: null,
  }))
  assert.equal((await client.settle({ generationId, outcome: 'success' })).status, 'committed')
  assert.equal((await client.settle({ generationId, outcome: 'failure' })).status, 'released')
  assert.equal(calls[0].name, 'recruitos_ai_credit_settle_versioned')
  assert.equal(calls[0].payload.p_tenant_id, tenantId)
  assert.equal(calls[0].payload.p_outcome, 'success')
  assert.equal(calls[1].payload.p_outcome, 'failure')
})

test('rejects caller-supplied entitlements and invalid tenant, actor, generation, month and TTL', async () => {
  assert.throws(() => createAiCreditReservationClient({ tenantId: 'bad', rpc: async () => ({ data: {} }) }))
  const { client, calls } = makeClient(() => ({ data: snapshot, error: null }))
  for (const patch of [
    { month: '2026-13' }, { task: 'unknown' }, { generationId: 'not-a-uuid' },
    { actorId: 'not-a-uuid' }, { ttlSeconds: 30 }, { includedCredits: 999 },
  ]) {
    await assert.rejects(() => client.reserve({ month: '2026-12', task: 'cv', generationId, actorId, ...patch }))
  }
  await assert.rejects(() => client.settle({ generationId: 'bad', outcome: 'success' }))
  assert.equal(calls.length, 0)
})

test('RPC errors and malformed snapshot results fail closed', async () => {
  const failed = makeClient(() => ({ data: null, error: { code: '42501' } }))
  await assert.rejects(() => failed.client.reserve({ month: '2026-12', task: 'cv', generationId, actorId }), /RPC failed/)
  const malformed = makeClient((name) => name === 'recruitos_get_ai_credit_snapshot'
    ? { data: { ...snapshot, planVersion: '' }, error: null }
    : { data: {}, error: null })
  await assert.rejects(() => malformed.client.reserve({ month: '2026-12', task: 'cv', generationId, actorId }))
})
