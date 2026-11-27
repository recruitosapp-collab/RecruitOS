import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeAiCreditLedger,
  assertAiCreditLedgerIntegrity,
  appendAiCreditLedgerEntry,
  getAiCreditLedgerBalances,
  createIncludedGrant,
  createAiUsageLedgerEntries,
  createAiCreditAdjustment,
} from './aiCreditLedger.js'

const makeEntry = (overrides = {}) => ({
  id: 'entry-1', type: 'usage', bucket: 'included', creditsDelta: -1,
  month: '2026-11', idempotencyKey: 'key-1', createdAt: '2026-11-20T10:00:00.000Z',
  ...overrides,
})

test('ledger normalization ignores malformed entries for diagnostics', () => {
  assert.deepEqual(normalizeAiCreditLedger([
    makeEntry(), null, { ...makeEntry(), creditsDelta: 0 }, { ...makeEntry(), type: 'unknown' },
  ]), [makeEntry()])
})

test('accounting refuses malformed, unsafe, oversized and duplicate historical rows', () => {
  const invalidRows = [
    { ...makeEntry(), creditsDelta: Number.MAX_SAFE_INTEGER + 1 },
    { ...makeEntry(), creditsDelta: 1_000_001 },
    { ...makeEntry(), month: '2026-13' },
    { ...makeEntry(), idempotencyKey: '   ' },
    { ...makeEntry(), createdAt: 'not-a-date' },
  ]
  for (const invalid of invalidRows) {
    assert.throws(() => assertAiCreditLedgerIntegrity([invalid]), /invalid history/)
    assert.throws(() => getAiCreditLedgerBalances([invalid]), /invalid history/)
    assert.throws(() => appendAiCreditLedgerEntry([invalid], makeEntry({ id: 'next', idempotencyKey: 'next' })), /invalid history/)
  }
  assert.throws(() => assertAiCreditLedgerIntegrity([makeEntry(), makeEntry({ id: 'entry-2' })]), /duplicate/)
  assert.throws(() => assertAiCreditLedgerIntegrity([makeEntry(), makeEntry({ id: 'entry-2', idempotencyKey: 'key-1' })]), /duplicate/)
})

test('append is immutable and idempotent only for matching immutable event metadata', () => {
  const source = [makeEntry()]
  const refund = makeEntry({
    id: 'entry-2', type: 'refund', bucket: 'purchased', creditsDelta: 2,
    idempotencyKey: 'key-2', reason: 'Approved unused-credit refund',
  })
  const appended = appendAiCreditLedgerEntry(source, refund)
  assert.equal(source.length, 1)
  assert.equal(appended.ledger.length, 2)
  const duplicate = appendAiCreditLedgerEntry(appended.ledger, { ...refund, id: 'entry-3', createdAt: '2026-11-21T00:00:00.000Z' })
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.entry.id, 'entry-2')
  assert.equal(duplicate.ledger.length, 2)
  assert.throws(() => appendAiCreditLedgerEntry(appended.ledger, { ...refund, id: 'entry-4', creditsDelta: 3 }), /conflicts with immutable history/)
  assert.throws(() => appendAiCreditLedgerEntry(appended.ledger, { ...refund, id: 'entry-5', actorId: 'different-owner' }), /conflicts with immutable history/)
  assert.throws(() => appendAiCreditLedgerEntry(appended.ledger, { ...refund, id: 'entry-1', idempotencyKey: 'key-3' }), /ID conflicts/)
})

test('included grant is positive, monthly, and expires at next month UTC', () => {
  const grant = createIncludedGrant({
    month: '2026-11', credits: 50, id: 'grant-1',
    idempotencyKey: 'included-grant:2026-11',
    at: new Date('2026-11-20T00:00:00.000Z'),
  })
  assert.equal(grant.creditsDelta, 50)
  assert.equal(grant.expiresAt, '2026-12-01T00:00:00.000Z')
  assert.throws(() => createIncludedGrant({ month: '2026-11', credits: 0, id: 'zero', idempotencyKey: 'zero' }), /positive integer/)
  assert.throws(() => createIncludedGrant({ month: '2026-13', credits: 1, id: 'bad-month', idempotencyKey: 'bad-month' }), /month/)
})

test('balances sum buckets and ignore expired credits only after integrity validation', () => {
  const ledger = [
    makeEntry({ creditsDelta: 10, bucket: 'included', type: 'included_grant', idempotencyKey: 'g1', expiresAt: '2026-12-01T00:00:00.000Z' }),
    makeEntry({ creditsDelta: -3, idempotencyKey: 'u1' }),
    makeEntry({ creditsDelta: 20, bucket: 'purchased', type: 'purchase', idempotencyKey: 'p1' }),
    makeEntry({ creditsDelta: 5, bucket: 'admin', type: 'admin_adjustment', idempotencyKey: 'a1' }),
    makeEntry({ creditsDelta: 50, bucket: 'included', type: 'included_grant', idempotencyKey: 'old', month: '2026-10', expiresAt: '2026-11-01T00:00:00.000Z' }),
  ]
  const summary = getAiCreditLedgerBalances(ledger, { month: '2026-11', at: new Date('2026-11-20T00:00:00.000Z') })
  assert.equal(summary.total, 32)
  assert.equal(summary.balanceByBucket.included, 7)
  assert.equal(summary.balanceByBucket.purchased, 20)
  assert.equal(summary.balanceByBucket.admin, 5)
  assert.equal(summary.monthly, 32)
  assert.throws(() => getAiCreditLedgerBalances(ledger, { month: '2026-13' }), /month/)
})

test('generation creates a monthly included grant and idempotent usage', () => {
  let id = 0
  const idFactory = () => 'id-' + (++id)
  const args = {
    ledger: [], month: '2026-11', task: 'cv', generationId: 'request-1',
    includedCredits: 50, at: new Date('2026-11-20T00:00:00.000Z'), idFactory,
  }
  const result = createAiUsageLedgerEntries(args)
  assert.equal(result.ledger.length, 2)
  assert.equal(result.usageEntry.bucket, 'included')
  assert.equal(result.usageEntry.creditsDelta, -1)
  const duplicate = createAiUsageLedgerEntries({ ...args, ledger: result.ledger })
  assert.equal(duplicate.duplicate, true)
  assert.equal(duplicate.ledger.length, 2)
})

test('first ledger grant migrates prior monthly meter usage and expires included debits', () => {
  let id = 0
  const idFactory = () => 'migration-' + (++id)
  const result = createAiUsageLedgerEntries({
    ledger: [], month: '2026-11', task: 'jd', generationId: 'new-request',
    includedCredits: 5, priorUsageCredits: 3,
    at: new Date('2026-11-20T00:00:00.000Z'), idFactory,
  })
  assert.equal(result.ledger.length, 3)
  const summary = getAiCreditLedgerBalances(result.ledger, { month: '2026-11', at: new Date('2026-11-20T00:00:00.000Z') })
  assert.equal(summary.balanceByBucket.included, 1)
  const expired = getAiCreditLedgerBalances(result.ledger, { month: '2026-12', at: new Date('2026-12-01T00:00:00.000Z') })
  assert.equal(expired.balanceByBucket.included, 0)
})

test('generation uses unmetered bucket after included credits are exhausted', () => {
  const ledger = [
    makeEntry({ id: 'grant', type: 'included_grant', bucket: 'included', creditsDelta: 1, idempotencyKey: 'included-grant:2026-11', expiresAt: '2026-12-01T00:00:00.000Z' }),
    makeEntry({ id: 'used', type: 'usage', bucket: 'included', creditsDelta: -1, idempotencyKey: 'already-used' }),
  ]
  const result = createAiUsageLedgerEntries({
    ledger, month: '2026-11', task: 'email', generationId: 'request-2',
    includedCredits: 1, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'new-id',
  })
  assert.equal(result.usageEntry.bucket, 'unmetered')
})

test('monthly grant idempotency rejects amount, expiry and zero-entitlement conflicts', () => {
  const ledger = [makeEntry({
    id: 'grant', type: 'included_grant', bucket: 'included', creditsDelta: 50,
    idempotencyKey: 'included-grant:2026-11', expiresAt: '2026-12-02T00:00:00.000Z',
  })]
  assert.throws(() => createAiUsageLedgerEntries({
    ledger, month: '2026-11', task: 'cv', generationId: 'grant-conflict',
    includedCredits: 50, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'unused',
  }), /grant conflicts with the current entitlement snapshot/)
  const amountMismatch = [makeEntry({
    id: 'grant-amount', type: 'included_grant', bucket: 'included', creditsDelta: 51,
    idempotencyKey: 'included-grant:2026-11', expiresAt: '2026-12-01T00:00:00.000Z',
  })]
  assert.throws(() => createAiUsageLedgerEntries({
    ledger: amountMismatch, month: '2026-11', task: 'cv', generationId: 'grant-amount-conflict',
    includedCredits: 50, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'unused',
  }), /current entitlement snapshot/)
  const zeroEntitlement = [makeEntry({
    id: 'grant-zero', type: 'included_grant', bucket: 'included', creditsDelta: 50,
    idempotencyKey: 'included-grant:2026-11', expiresAt: '2026-12-01T00:00:00.000Z',
  })]
  assert.throws(() => createAiUsageLedgerEntries({
    ledger: zeroEntitlement, month: '2026-11', task: 'cv', generationId: 'zero-entitlement',
    includedCredits: 0, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'unused',
  }), /current entitlement snapshot/)
})

test('generation idempotency rejects a conflicting task, month or debit', () => {
  const existing = makeEntry({
    id: 'usage', type: 'usage', bucket: 'included', creditsDelta: -1,
    month: '2026-11', task: 'jd', idempotencyKey: 'ai-generation:request-3',
    referenceId: 'request-3', expiresAt: '2026-12-01T00:00:00.000Z',
  })
  assert.throws(() => createAiUsageLedgerEntries({
    ledger: [existing], month: '2026-11', task: 'cv', generationId: 'request-3',
    includedCredits: null, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'unused',
  }), /generation idempotency key conflicts/)
})

test('admin adjustment validates bounded amount, reason and identity', () => {
  const adjustment = createAiCreditAdjustment({
    creditsDelta: 10, reason: 'Support grant', actorId: 'owner-1',
    id: 'adj-1', idempotencyKey: 'adjust-1',
  })
  assert.equal(adjustment.type, 'admin_adjustment')
  assert.equal(adjustment.actorId, 'owner-1')
  assert.throws(() => createAiCreditAdjustment({ creditsDelta: 0, reason: 'No-op', id: 'x', idempotencyKey: 'x' }))
  assert.throws(() => createAiCreditAdjustment({ creditsDelta: 2, reason: 'x', id: 'x', idempotencyKey: 'x' }))
})

test('ledger normalization and append enforce event signs, buckets and bounded safe integers', () => {
  const invalid = [
    makeEntry({ type: 'included_grant', bucket: 'included', creditsDelta: -1 }),
    makeEntry({ type: 'included_grant', bucket: 'purchased', creditsDelta: 1 }),
    makeEntry({ type: 'purchase', bucket: 'purchased', creditsDelta: -1 }),
    makeEntry({ type: 'purchase', bucket: 'included', creditsDelta: 1 }),
    makeEntry({ type: 'usage', bucket: 'included', creditsDelta: 1 }),
    makeEntry({ type: 'expiration', bucket: 'included', creditsDelta: 1 }),
    makeEntry({ type: 'expiration', bucket: 'unmetered', creditsDelta: -1 }),
    makeEntry({ type: 'admin_adjustment', bucket: 'purchased', creditsDelta: 1 }),
    makeEntry({ creditsDelta: Number.MAX_SAFE_INTEGER + 1 }),
    makeEntry({ creditsDelta: 1_000_001 }),
  ]
  assert.deepEqual(normalizeAiCreditLedger(invalid), [])
  for (const entry of invalid) assert.throws(() => appendAiCreditLedgerEntry([], entry), /invalid history|invalid entry/)
  const refunds = normalizeAiCreditLedger([
    makeEntry({ type: 'refund', bucket: 'purchased', creditsDelta: 2 }),
    makeEntry({ type: 'refund', bucket: 'purchased', creditsDelta: -2, id: 'entry-2', idempotencyKey: 'refund-2' }),
  ])
  assert.equal(refunds.length, 2)
})
