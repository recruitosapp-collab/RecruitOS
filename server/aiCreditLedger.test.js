import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeAiCreditLedger, appendAiCreditLedgerEntry, getAiCreditLedgerBalances, createIncludedGrant, createAiUsageLedgerEntries, createAiCreditAdjustment } from './aiCreditLedger.js'

const makeEntry = (overrides = {}) => ({ id: 'entry-1', type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', idempotencyKey: 'key-1', createdAt: '2026-11-20T10:00:00.000Z', ...overrides })

test('ledger normalization ignores malformed entries', () => {
  assert.deepEqual(normalizeAiCreditLedger([makeEntry(), null, { ...makeEntry(), creditsDelta: 0 }, { ...makeEntry(), type: 'unknown' }]), [makeEntry()])
})
test('append is immutable and idempotent by idempotency key', () => {
  const source = [makeEntry()]
  const appended = appendAiCreditLedgerEntry(source, makeEntry({ id: 'entry-2', idempotencyKey: 'key-2', creditsDelta: 2, type: 'refund' }))
  assert.equal(source.length, 1); assert.equal(appended.ledger.length, 2)
  const duplicate = appendAiCreditLedgerEntry(appended.ledger, makeEntry({ id: 'entry-3', idempotencyKey: 'key-2', creditsDelta: 2, type: 'refund' }))
  assert.equal(duplicate.duplicate, true); assert.equal(duplicate.conflict, false); assert.equal(duplicate.entry.id, 'entry-2'); assert.equal(duplicate.ledger.length, 2)
})

test('ledger idempotency key reuse with a different business payload is a conflict', () => {
  const original = makeEntry({ id: 'entry-2', idempotencyKey: 'admin-adjustment:support-1', type: 'admin_adjustment', bucket: 'admin', creditsDelta: 25, reason: 'Support grant', actorId: 'owner-1' })
  const ledger = appendAiCreditLedgerEntry([], original).ledger
  const replay = appendAiCreditLedgerEntry(ledger, { ...original, id: 'entry-3', creditsDelta: 250 })
  assert.equal(replay.duplicate, true)
  assert.equal(replay.conflict, true)
  assert.equal(replay.entry.id, 'entry-2')
  assert.equal(replay.ledger.length, 1)
})
test('included grant is monthly, idempotent, and expires at next month UTC', () => {
  const grant = createIncludedGrant({ month: '2026-11', credits: 50, id: 'grant-1', idempotencyKey: 'included-grant:2026-11', at: new Date('2026-11-20T00:00:00.000Z') })
  assert.equal(grant.creditsDelta, 50); assert.equal(grant.expiresAt, '2026-12-01T00:00:00.000Z')
})
test('balances sum buckets and ignore expired credits', () => {
  const ledger = [
    makeEntry({ creditsDelta: 10, bucket: 'included', type: 'included_grant', idempotencyKey: 'g1', expiresAt: '2026-12-01T00:00:00.000Z' }),
    makeEntry({ creditsDelta: -3, idempotencyKey: 'u1' }),
    makeEntry({ creditsDelta: 20, bucket: 'purchased', type: 'purchase', idempotencyKey: 'p1' }),
    makeEntry({ creditsDelta: 5, bucket: 'admin', type: 'admin_adjustment', idempotencyKey: 'a1' }),
    makeEntry({ creditsDelta: 50, bucket: 'included', type: 'included_grant', idempotencyKey: 'old', month: '2026-10', expiresAt: '2026-11-01T00:00:00.000Z' }),
  ]
  const summary = getAiCreditLedgerBalances(ledger, { month: '2026-11', at: new Date('2026-11-20T00:00:00.000Z') })
  assert.equal(summary.total, 32); assert.equal(summary.balanceByBucket.included, 7); assert.equal(summary.balanceByBucket.purchased, 20); assert.equal(summary.balanceByBucket.admin, 5); assert.equal(summary.monthly, 32)
})
test('generation creates a monthly included grant and idempotent usage', () => {
  let id = 0; const idFactory = () => `id-${++id}`
  const args = { ledger: [], month: '2026-11', task: 'cv', generationId: 'request-1', includedCredits: 50, at: new Date('2026-11-20T00:00:00.000Z'), idFactory }
  const result = createAiUsageLedgerEntries(args)
  assert.equal(result.ledger.length, 2); assert.equal(result.usageEntry.bucket, 'included'); assert.equal(result.usageEntry.creditsDelta, -1)
  const duplicate = createAiUsageLedgerEntries({ ...args, ledger: result.ledger })
  assert.equal(duplicate.duplicate, true); assert.equal(duplicate.ledger.length, 2)
})
test('first ledger grant migrates prior monthly meter usage and expires included debits', () => {
  let id = 0; const idFactory = () => 'migration-' + (++id)
  const result = createAiUsageLedgerEntries({ ledger: [], month: '2026-11', task: 'jd', generationId: 'new-request', includedCredits: 5, priorUsageCredits: 3, at: new Date('2026-11-20T00:00:00.000Z'), idFactory })
  assert.equal(result.ledger.length, 3)
  const summary = getAiCreditLedgerBalances(result.ledger, { month: '2026-11', at: new Date('2026-11-20T00:00:00.000Z') })
  assert.equal(summary.balanceByBucket.included, 1)
  const expired = getAiCreditLedgerBalances(result.ledger, { month: '2026-12', at: new Date('2026-12-01T00:00:00.000Z') })
  assert.equal(expired.balanceByBucket.included, 0)
})
test('generation uses unmetered bucket after included credits are exhausted', () => {
  const ledger = [makeEntry({ id: 'grant', type: 'included_grant', bucket: 'included', creditsDelta: 1, idempotencyKey: 'included-grant:2026-11' }), makeEntry({ id: 'used', type: 'usage', bucket: 'included', creditsDelta: -1, idempotencyKey: 'already-used' })]
  const result = createAiUsageLedgerEntries({ ledger, month: '2026-11', task: 'email', generationId: 'request-2', includedCredits: 1, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'new-id' })
  assert.equal(result.usageEntry.bucket, 'unmetered')
})
test('admin adjustment validates amount and reason', () => {
  const adjustment = createAiCreditAdjustment({ creditsDelta: 10, reason: 'Support grant', actorId: 'owner-1', id: 'adj-1', idempotencyKey: 'adjust-1' })
  assert.equal(adjustment.type, 'admin_adjustment'); assert.equal(adjustment.actorId, 'owner-1')
  assert.throws(() => createAiCreditAdjustment({ creditsDelta: 0, reason: 'No-op', id: 'x', idempotencyKey: 'x' }))
  assert.throws(() => createAiCreditAdjustment({ creditsDelta: 2, reason: 'x', id: 'x', idempotencyKey: 'x' }))
})

test('included grants reject zero credits and invalid calendar months', () => {
  assert.throws(() => createIncludedGrant({ month: '2026-11', credits: 0, id: 'grant-zero', idempotencyKey: 'grant-zero' }), /positive integer/)
  for (const month of ['2026-00', '2026-13', '2026-2', '2026-02-30', 'not-a-month']) {
    assert.throws(() => createIncludedGrant({ month, credits: 10, id: 'grant-invalid', idempotencyKey: 'grant-invalid' }), /YYYY-MM/)
  }
})

test('AI usage ledger rejects missing generation identity and invalid month before creating entries', () => {
  const base = {
    ledger: [],
    month: '2026-11',
    task: 'cv',
    generationId: 'request-1',
    includedCredits: 50,
    at: new Date('2026-11-20T00:00:00.000Z'),
    idFactory: () => 'new-id',
  }
  assert.throws(() => createAiUsageLedgerEntries({ ...base, generationId: '' }), /generation identity/)
  assert.throws(() => createAiUsageLedgerEntries({ ...base, generationId: undefined }), /generation identity/)
  assert.throws(() => createAiUsageLedgerEntries({ ...base, month: '2026-13' }), /YYYY-MM/)
})

test('AI usage ledger requires a task and ID factory', () => {
  const base = { month: '2026-11', generationId: 'request-1', includedCredits: 50, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'new-id' }
  assert.throws(() => createAiUsageLedgerEntries({ ...base, task: '' }), /task is required/)
  assert.throws(() => createAiUsageLedgerEntries({ ...base, task: 'cv', idFactory: null }), /ID factory is required/)
})
test('admin adjustments require an actor, stable identity, and valid timestamp', () => {
  const base = {
    creditsDelta: 10,
    reason: 'Support grant',
    actorId: 'owner-1',
    id: 'adj-1',
    idempotencyKey: 'adjust-1',
    at: new Date('2026-11-20T00:00:00.000Z'),
  }
  assert.throws(() => createAiCreditAdjustment({ ...base, actorId: '' }), /actor is required/)
  assert.throws(() => createAiCreditAdjustment({ ...base, id: '  ' }), /identity is required/)
  assert.throws(() => createAiCreditAdjustment({ ...base, idempotencyKey: '  ' }), /identity is required/)
  assert.throws(() => createAiCreditAdjustment({ ...base, at: new Date('invalid') }), /valid Date/)
})


test('normalization rejects blank or non-string ledger identities', () => {
  const malformed = [
    makeEntry({ id: '' }),
    makeEntry({ id: '   ' }),
    makeEntry({ id: 7 }),
    makeEntry({ idempotencyKey: '' }),
    makeEntry({ idempotencyKey: '   ' }),
    makeEntry({ idempotencyKey: 7 }),
  ]
  assert.deepEqual(normalizeAiCreditLedger(malformed), [])
})

test('append rejects blank or non-string ledger identities', () => {
  const base = makeEntry({ id: 'entry-valid', idempotencyKey: 'key-valid' })
  for (const entry of [
    { ...base, id: '' },
    { ...base, id: '   ' },
    { ...base, id: 7 },
    { ...base, idempotencyKey: '' },
    { ...base, idempotencyKey: '   ' },
    { ...base, idempotencyKey: 7 },
  ]) {
    assert.throws(() => appendAiCreditLedgerEntry([], entry), /Invalid AI credit ledger entry/)
  }
})
