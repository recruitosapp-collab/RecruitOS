import test from 'node:test'
import assert from 'node:assert/strict'
import { createAiCreditReservationClient } from './aiCreditReservationClient.js'

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const reservationId = '00000000-0000-4000-8000-000000000010'
const actorId = '00000000-0000-4000-8000-000000000020'

function clientWith(response) {
  const calls = []
  const client = createAiCreditReservationClient({
    tenantId,
    rpc: async (name, payload) => {
      calls.push({ name, payload })
      return typeof response === 'function' ? response(name, payload) : response
    },
  })
  return { client, calls }
}

test('reservation pins tenant and preserves explicit unlimited entitlements', async () => {
  const { client, calls } = clientWith({
    data: {
      allowed: true, duplicate: false, status: 'reserved',
      reservationId, bucket: 'unmetered',
      check: { limit: null, used: null, remaining: null },
    },
    error: null,
  })
  const result = await client.reserve({
    month: '2026-11', task: 'jd', generationId: 'generation-0001',
    includedCredits: null, priorUsageCredits: 0, enforcementEnabled: true,
    actorId,
  })
  assert.equal(result.allowed, true)
  assert.equal(result.bucket, 'unmetered')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].name, 'recruitos_ai_credit_reserve')
  assert.equal(calls[0].payload.p_tenant_id, tenantId)
  assert.equal(calls[0].payload.p_included_credits, null)
  assert.equal(calls[0].payload.p_ttl_seconds, 900)
})

test('reservation validates month, task, counts and idempotency identity before RPC', async () => {
  const { client, calls } = clientWith({ data: {}, error: null })
  const base = {
    month: '2026-11', task: 'cv', generationId: 'generation-0002',
    includedCredits: 50, priorUsageCredits: 0, enforcementEnabled: true, actorId,
  }
  for (const patch of [
    { month: '2026-13' },
    { month: '0000-11' },
    { task: 'unknown' },
    { generationId: ' padded ' },
    { includedCredits: Number.MAX_SAFE_INTEGER + 1 },
    { priorUsageCredits: 1.5 },
    { enforcementEnabled: 'true' },
  ]) {
    await assert.rejects(() => client.reserve({ ...base, ...patch }))
  }
  assert.equal(calls.length, 0)
})

test('blocked reservation is distinguished from an idempotent duplicate', async () => {
  const blocked = clientWith({
    data: { allowed: false, blocked: true, duplicate: false, check: { limit: 10, used: 10, remaining: 0 } },
    error: null,
  })
  const blockedResult = await blocked.client.reserve({
    month: '2026-11', task: 'cv', generationId: 'generation-blocked',
    includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true, actorId,
  })
  assert.equal(blockedResult.blocked, true)
  assert.equal(blockedResult.duplicate, false)

  const duplicate = clientWith({
    data: { allowed: false, duplicate: true, status: 'committed', reason: 'already committed' },
    error: null,
  })
  const duplicateResult = await duplicate.client.reserve({
    month: '2026-11', task: 'cv', generationId: 'generation-duplicate',
    includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true, actorId,
  })
  assert.equal(duplicateResult.duplicate, true)
  assert.equal(duplicateResult.status, 'committed')
})

test('settlement uses the pinned tenant and accepts idempotent success', async () => {
  const { client, calls } = clientWith({
    data: { allowed: true, duplicate: true, status: 'committed', entry: { id: 'ledger-entry' } },
    error: null,
  })
  const result = await client.settle({ generationId: 'generation-0003', outcome: 'success' })
  assert.equal(result.allowed, true)
  assert.equal(result.duplicate, true)
  assert.equal(calls[0].name, 'recruitos_ai_credit_settle_reservation')
  assert.equal(calls[0].payload.p_tenant_id, tenantId)
  assert.equal(calls[0].payload.p_outcome, 'success')
})

test('failed generation settlement releases its reservation', async () => {
  const { client, calls } = clientWith({
    data: { allowed: true, duplicate: false, status: 'released' },
    error: null,
  })
  const result = await client.settle({ generationId: 'generation-0004', outcome: 'failure' })
  assert.equal(result.allowed, true)
  assert.equal(result.status, 'released')
  assert.equal(calls[0].payload.p_outcome, 'failure')
})

test('malformed reservation and settlement RPC results fail closed', async () => {
  const invalidReservation = clientWith({ data: { allowed: true, status: 'reserved', reservationId: 'bad', bucket: 'included' }, error: null })
  await assert.rejects(() => invalidReservation.client.reserve({
    month: '2026-11', task: 'cv', generationId: 'generation-0005',
    includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true, actorId,
  }))
  const invalidSettlement = clientWith({ data: { allowed: true, duplicate: false, status: 'expired' }, error: null })
  await assert.rejects(() => invalidSettlement.client.settle({ generationId: 'generation-0006', outcome: 'success' }))
})

test('RPC failures do not produce a permissive local reservation', async () => {
  const { client } = clientWith({ data: null, error: { code: '42501' } })
  await assert.rejects(() => client.reserve({
    month: '2026-11', task: 'cv', generationId: 'generation-0007',
    includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true, actorId,
  }), /RPC failed/)
})

test('reservation requires a valid authenticated actor UUID before RPC', async () => {
  const { client, calls } = clientWith({ data: {}, error: null })
  const base = {
    month: '2026-11', task: 'jd', generationId: 'generation-actor',
    includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true,
  }
  await assert.rejects(() => client.reserve(base), /AI credit actor ID is invalid/)
  await assert.rejects(() => client.reserve({ ...base, actorId: 'owner-1' }), /valid UUID/)
  assert.equal(calls.length, 0)
})
