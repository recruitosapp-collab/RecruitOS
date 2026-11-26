import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { normalizeAiCreditLedger, assertAiCreditLedgerIntegrity, appendAiCreditLedgerEntry, getAiCreditLedgerBalances, createIncludedGrant, createAiUsageLedgerEntries, createAiCreditAdjustment } from './aiCreditLedger.js'

const makeEntry = (overrides = {}) => ({ id: 'entry-1', type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', idempotencyKey: 'key-1', createdAt: '2026-11-20T10:00:00.000Z', ...overrides })

test('ledger normalization ignores malformed entries', () => {
  assert.deepEqual(normalizeAiCreditLedger([makeEntry(), null, { ...makeEntry(), creditsDelta: 0 }, { ...makeEntry(), type: 'unknown' }]), [makeEntry()])
})
test('balance and mutation paths fail closed instead of silently dropping malformed ledger rows', () => {
  const malformed = [makeEntry(), makeEntry({ id: 'bad-entry', idempotencyKey: 'bad-entry', creditsDelta: 'not-a-number' })]
  assert.equal(normalizeAiCreditLedger(malformed).length, 1)
  assert.throws(() => assertAiCreditLedgerIntegrity(malformed), /malformed entries/)
  assert.throws(() => getAiCreditLedgerBalances(malformed, { at: new Date('2026-11-20T00:00:00.000Z') }), /malformed entries/)
  assert.throws(() => appendAiCreditLedgerEntry(malformed, makeEntry({ id: 'next', idempotencyKey: 'next' })), /malformed entries/)
})

test('ledger integrity rejects duplicate idempotency keys and unsafe aggregate balances', () => {
  const duplicateKeys = [makeEntry(), makeEntry({ id: 'second-id' })]
  assert.throws(() => assertAiCreditLedgerIntegrity(duplicateKeys), /duplicate idempotency keys/)

  const overflow = [
    makeEntry({ id: 'grant-max', type: 'included_grant', creditsDelta: Number.MAX_SAFE_INTEGER, idempotencyKey: 'grant-max' }),
    makeEntry({ id: 'refund-one', type: 'refund', creditsDelta: 1, idempotencyKey: 'refund-one' }),
  ]
  assert.throws(() => getAiCreditLedgerBalances(overflow, { at: new Date('2026-11-20T00:00:00.000Z') }), /safe integer range/)

  const monthlyOverflow = [
    makeEntry({ id: 'nov-grant', type: 'included_grant', creditsDelta: Number.MAX_SAFE_INTEGER, idempotencyKey: 'nov-grant', month: '2026-11' }),
    makeEntry({ id: 'oct-usage', type: 'usage', creditsDelta: -Number.MAX_SAFE_INTEGER, idempotencyKey: 'oct-usage', month: '2026-10' }),
    makeEntry({ id: 'nov-refund', type: 'refund', creditsDelta: 1, idempotencyKey: 'nov-refund', month: '2026-11' }),
  ]
  assert.throws(() => getAiCreditLedgerBalances(monthlyOverflow, { month: '2026-11', at: new Date('2026-11-20T00:00:00.000Z') }), /monthly credit balance/)
})

test('append is immutable and idempotent by idempotency key', () => {
  const source = [makeEntry()]
  const appended = appendAiCreditLedgerEntry(source, makeEntry({ id: 'entry-2', idempotencyKey: 'key-2', creditsDelta: 2, type: 'refund' }))
  assert.equal(source.length, 1); assert.equal(appended.ledger.length, 2)
  const duplicate = appendAiCreditLedgerEntry(appended.ledger, makeEntry({ id: 'entry-3', idempotencyKey: 'key-2' }))
  assert.equal(duplicate.duplicate, true); assert.equal(duplicate.entry.id, 'entry-2'); assert.equal(duplicate.ledger.length, 2)
})
test('included grant is monthly, idempotent, and expires at next month UTC', () => {
  const grant = createIncludedGrant({ month: '2026-11', credits: 50, id: 'grant-1', idempotencyKey: 'included-grant:2026-11', at: new Date('2026-11-20T00:00:00.000Z') })
  assert.equal(grant.creditsDelta, 50); assert.equal(grant.expiresAt, '2026-12-01T00:00:00.000Z')
})
test('rejects invalid calendar months before creating grants or usage entries', () => {
  for (const month of ['2026-1', '2026-00', '2026-13', '0000-11', '26-11', '', null]) {
    assert.throws(() => createIncludedGrant({
      month, credits: 50, id: 'grant-invalid', idempotencyKey: 'invalid-month',
      at: new Date('2026-11-20T00:00:00.000Z'),
    }), /valid YYYY-MM/)
    assert.throws(() => createAiUsageLedgerEntries({
      ledger: [], month, task: 'cv', generationId: 'generation-invalid-month',
      includedCredits: 0, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'unused',
    }), /valid YYYY-MM/)
  }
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
test('explicit null included credits preserve unlimited Enterprise AI usage', () => {
  const result = createAiUsageLedgerEntries({
    ledger: [], month: '2026-11', task: 'cv', generationId: 'enterprise-request',
    includedCredits: null, at: new Date('2026-11-20T00:00:00.000Z'), idFactory: () => 'enterprise-entry',
  })
  assert.equal(result.usageEntry.bucket, 'unmetered')
  assert.equal(result.usageEntry.creditsDelta, -1)
  assert.equal(result.ledger.length, 1)
  for (const invalid of [undefined, 'unlimited', -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => createAiUsageLedgerEntries({
      ledger: [], month: '2026-11', task: 'cv', generationId: 'invalid-plan',
      includedCredits: invalid, idFactory: () => 'invalid-entry',
    }), /safe integer or explicit null/)
  }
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
test('AI usage SQL migration enforces calendar-month validation at the RPC boundary', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261126100000_recruitos_ai_credit_month_validation.sql', import.meta.url), 'utf8')
  assert.ok(migration.includes("p_month is null"))
  assert.ok(migration.includes("p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$'"))
  assert.ok(migration.includes("left(p_month, 4) = '0000'"))
  assert.ok(migration.includes('ai_credit_ledger_month_calendar_check'))
  assert.ok(migration.includes('not valid'))
  assert.ok(migration.includes('pg_advisory_xact_lock'))
  assert.ok(migration.includes("where tenant_id = p_tenant_id and idempotency_key = v_usage_key"))
  assert.ok(migration.includes('to service_role'))
  assert.ok(migration.includes('p_included_credits is not null and p_included_credits > 0'))
  assert.ok(migration.includes('p_included_credits is not null and p_prior_usage_credits > 0'))
  assert.ok(migration.includes('p_enforcement_enabled and p_included_credits is not null'))
  assert.ok(!migration.includes('or p_included_credits is null'))
})
