import test from 'node:test'
import assert from 'node:assert/strict'
import { createAiCreditReservation, getAiCreditReservationState, settleAiCreditReservation, refundAiCreditReservation, reconcileAiCreditReservations } from './aiCreditReservations.js'
import { getAiCreditLedgerBalances } from './aiCreditLedger.js'

const at = new Date('2026-11-26T00:00:00.000Z')
const makeIds = () => { let id = 0; return () => 'reservation-test-' + (++id) }

function reserve(ledger = [], overrides = {}) {
  return createAiCreditReservation({
    ledger, month: '2026-11', task: 'cv', generationId: 'generation-1',
    credits: 1, includedCredits: 5, priorUsageCredits: 0, enforcementEnabled: true,
    at, idFactory: makeIds(), ...overrides,
  })
}

test('reservation reduces available credits while keeping the amount visible as reserved', () => {
  const result = reserve()
  const balances = getAiCreditLedgerBalances(result.ledger, { month: '2026-11', at })
  assert.equal(result.reservationEntry.type, 'reservation')
  assert.equal(balances.availableByBucket.included, 4)
  assert.equal(balances.reservedByBucket.included, 1)
  assert.equal(balances.monthly, 4)
})

test('reservation is idempotent and rejects reuse with different request details', () => {
  const first = reserve()
  const duplicate = reserve(first.ledger)
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.ledger.length, first.ledger.length)
  assert.throws(() => reserve(first.ledger, { credits: 2 }), /reused with different request details/)
})

test('concurrent reservations cannot oversubscribe finite included credits in the ledger model', () => {
  const first = reserve([], { includedCredits: 1, generationId: 'generation-a' })
  const second = reserve(first.ledger, { includedCredits: 1, generationId: 'generation-b' })
  assert.equal(second.blocked, true)
  assert.equal(second.reason, 'AI credits exhausted')
  assert.equal(getAiCreditLedgerBalances(second.ledger, { at }).reservedByBucket.included, 1)
})

const bucketGrant = (bucket, credits, id, expiresAt) => ({
  id, type: bucket === 'purchased' ? 'purchase' : 'admin_adjustment', bucket,
  creditsDelta: credits, month: '2026-11', idempotencyKey: 'grant:' + id,
  createdAt: at.toISOString(), ...(expiresAt ? { expiresAt } : {}),
})

test('finite plans spend included monthly credits before admin and purchased balances', () => {
  const result = reserve([
    bucketGrant('admin', 5, 'admin-first'),
    bucketGrant('purchased', 8, 'purchased-last'),
  ], { includedCredits: 2 })
  assert.equal(result.reservationEntry.bucket, 'included')
  const balances = getAiCreditLedgerBalances(result.ledger, { at })
  assert.equal(balances.availableByBucket.admin, 5)
  assert.equal(balances.availableByBucket.purchased, 8)
})

test('admin support grants are spent after included credits and before purchased top-ups', () => {
  const result = reserve([
    bucketGrant('admin', 2, 'admin-second'),
    bucketGrant('purchased', 4, 'purchased-third'),
  ], { includedCredits: 0 })
  assert.equal(result.reservationEntry.bucket, 'admin')
  const balances = getAiCreditLedgerBalances(result.ledger, { at })
  assert.equal(balances.availableByBucket.admin, 1)
  assert.equal(balances.availableByBucket.purchased, 4)
})

test('purchased top-ups are spent only after included and admin balances are exhausted', () => {
  const result = reserve([bucketGrant('purchased', 3, 'purchased-final')], { includedCredits: 0 })
  assert.equal(result.reservationEntry.bucket, 'purchased')
  assert.equal(getAiCreditLedgerBalances(result.ledger, { at }).availableByBucket.purchased, 2)
})

test('zero-included finite plans block when no admin or purchased balance exists', () => {
  const result = reserve([], { includedCredits: 0 })
  assert.equal(result.blocked, true)
  assert.equal(result.availableCredits, 0)
})

test('expiring non-included grants are not spent before lot-aware expiry handling exists', () => {
  const result = reserve([
    bucketGrant('purchased', 3, 'expiring-topup', '2026-12-01T00:00:00.000Z'),
  ], { includedCredits: 0 })
  assert.equal(result.blocked, true)
  assert.equal(result.reservationEntry, undefined)
})

test('unlimited plans remain unmetered and do not consume admin or purchased balances', () => {
  const result = reserve([
    bucketGrant('admin', 2, 'admin-unlimited'),
    bucketGrant('purchased', 3, 'purchased-unlimited'),
  ], { includedCredits: null })
  assert.equal(result.reservationEntry.bucket, 'unmetered')
  const balances = getAiCreditLedgerBalances(result.ledger, { at })
  assert.equal(balances.availableByBucket.admin, 2)
  assert.equal(balances.availableByBucket.purchased, 3)
})

test('settled refunds restore purchased credits to the original bucket exactly once', () => {
  const first = reserve([bucketGrant('purchased', 1, 'purchased-refund')], { includedCredits: 0 })
  const settled = settleAiCreditReservation({ ledger: first.ledger, generationId: 'generation-1', at, idFactory: makeIds() })
  const refunded = refundAiCreditReservation({
    ledger: settled.ledger, generationId: 'generation-1',
    reason: 'Verified failed generation', actorId: 'owner-1', at, idFactory: makeIds(),
  })
  const balances = getAiCreditLedgerBalances(refunded.ledger, { month: '2026-11', at })
  assert.equal(refunded.status, 'refunded')
  assert.equal(balances.availableByBucket.purchased, 1)
})

test('a single reservation is not split across admin and purchased buckets', () => {
  const result = reserve([
    bucketGrant('admin', 1, 'admin-partial'),
    bucketGrant('purchased', 1, 'purchased-partial'),
  ], { includedCredits: 0, credits: 2 })
  assert.equal(result.blocked, true)
  assert.equal(result.availableCredits, 2)
})

test('settlement converts a hold to a usage debit without changing available balance', () => {
  const first = reserve()
  const settled = settleAiCreditReservation({ ledger: first.ledger, generationId: 'generation-1', at, idFactory: makeIds() })
  const balances = getAiCreditLedgerBalances(settled.ledger, { month: '2026-11', at })
  assert.equal(settled.usageEntry.type, 'usage')
  assert.equal(balances.availableByBucket.included, 4)
  assert.equal(balances.reservedByBucket.included, 0)
  assert.equal(getAiCreditReservationState(settled.ledger, 'generation-1').status, 'settled')
  const duplicate = settleAiCreditReservation({ ledger: settled.ledger, generationId: 'generation-1', at, idFactory: makeIds() })
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.ledger.length, settled.ledger.length)
})

test('failed generation releases an outstanding reservation and repeated refund is idempotent', () => {
  const first = reserve()
  const released = refundAiCreditReservation({ ledger: first.ledger, generationId: 'generation-1', reason: 'Model request failed', at, idFactory: makeIds() })
  const balances = getAiCreditLedgerBalances(released.ledger, { month: '2026-11', at })
  assert.equal(released.status, 'released')
  assert.equal(balances.availableByBucket.included, 5)
  assert.equal(balances.reservedByBucket.included, 0)
  const duplicate = refundAiCreditReservation({ ledger: released.ledger, generationId: 'generation-1', reason: 'Model request failed', at, idFactory: makeIds() })
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.ledger.length, released.ledger.length)
})

test('refund after settlement restores the original bucket exactly once', () => {
  const first = reserve()
  const settled = settleAiCreditReservation({ ledger: first.ledger, generationId: 'generation-1', at, idFactory: makeIds() })
  const refunded = refundAiCreditReservation({ ledger: settled.ledger, generationId: 'generation-1', reason: 'Provider reported a failed job', actorId: 'owner-1', at, idFactory: makeIds() })
  const balances = getAiCreditLedgerBalances(refunded.ledger, { month: '2026-11', at })
  assert.equal(refunded.status, 'refunded')
  assert.equal(balances.availableByBucket.included, 5)
  assert.equal(balances.reservedByBucket.included, 0)
  const duplicate = refundAiCreditReservation({ ledger: refunded.ledger, generationId: 'generation-1', reason: 'Provider reported a failed job', at, idFactory: makeIds() })
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.ledger.length, refunded.ledger.length)
})

test('unlimited Enterprise reservations use the unmetered bucket', () => {
  const result = reserve([], { includedCredits: null })
  const balances = getAiCreditLedgerBalances(result.ledger, { at })
  assert.equal(result.reservationEntry.bucket, 'unmetered')
  assert.equal(balances.reservedByBucket.unmetered, 1)
})

test('reconciliation reports stale reservations without automatically refunding them', () => {
  const first = reserve([], { at: new Date('2026-11-25T23:00:00.000Z') })
  const report = reconcileAiCreditReservations(first.ledger, { at, staleAfterMs: 60 * 60 * 1000 })
  assert.equal(report.reserved, 1)
  assert.equal(report.staleReservations.length, 1)
  assert.equal(getAiCreditReservationState(first.ledger, 'generation-1').status, 'reserved')
})

test('reservation operations reject malformed or duplicate ledger rows instead of undercounting credits', () => {
  const first = reserve()
  const malformed = [...first.ledger, {
    id: 'corrupt-entry', type: 'usage', bucket: 'included', creditsDelta: 'minus-one',
    month: '2026-11', task: 'cv', idempotencyKey: 'corrupt-entry',
    createdAt: at.toISOString(),
  }]
  assert.throws(() => reserve(malformed, { generationId: 'generation-2' }), /malformed entries/)

  const duplicate = [...first.ledger, { ...first.ledger[0], id: 'duplicate-id' }]
  assert.throws(() => getAiCreditReservationState(duplicate, 'generation-1'), /duplicate idempotency keys/)
})

test('reconciliation rejects unlinked reservation release and refund ledger entries', () => {
  const first = reserve()
  const badRelease = [...first.ledger, {
    id: 'unlinked-release', type: 'reservation_release', bucket: 'included', creditsDelta: 1,
    month: '2026-11', task: 'cv', referenceId: 'generation-1',
    idempotencyKey: 'manual-release', reason: 'Unlinked release', createdAt: at.toISOString(),
  }]
  assert.throws(() => getAiCreditReservationState(badRelease, 'generation-1'), /invalid reservation release idempotency/)

  const badRefund = [...first.ledger, {
    id: 'unlinked-refund', type: 'refund', bucket: 'included', creditsDelta: 1,
    month: '2026-11', task: 'cv', referenceId: 'generation-1',
    idempotencyKey: 'manual-refund', reason: 'Unlinked refund', createdAt: at.toISOString(),
  }]
  assert.throws(() => reconcileAiCreditReservations(badRefund, { at }), /invalid reservation refund idempotency/)
})

test('reconciliation rejects a settlement whose usage debit is missing', () => {
  const first = reserve()
  const settled = settleAiCreditReservation({ ledger: first.ledger, generationId: 'generation-1', at, idFactory: makeIds() })
  const corrupted = settled.ledger.filter((entry) => entry.idempotencyKey !== 'ai-generation:generation-1')
  assert.throws(() => reconcileAiCreditReservations(corrupted, { at }), /missing its usage debit/)
})

test('reservation inputs fail closed for malformed values', () => {
  for (const month of ['2026-13', '0000-11', '2026-1']) assert.throws(() => reserve([], { month }), /valid YYYY-MM/)
  for (const includedCredits of [undefined, 'unlimited', -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => reserve([], { includedCredits }), /entitlement/)
  }
  assert.throws(() => reserve([], { credits: 0 }), /positive safe integer/)
  assert.throws(() => reserve([], { enforcementEnabled: 'true' }), /must be boolean/)
})
