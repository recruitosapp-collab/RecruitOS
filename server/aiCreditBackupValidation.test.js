import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeAiCreditLedgerRestoreEntries, validateAiCreditLedgerBackupSnapshot } from './aiCreditBackupValidation.js'

const TENANT = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const OTHER = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43'
const ID = 'f1c5e3d0-5b2a-4d4e-8f10-112233445577'
const validRow = (overrides = {}) => ({
  id: ID, tenant_id: TENANT, entry_type: 'usage', bucket: 'included',
  credits_delta: -1, month: '2026-11', task: 'cv', idempotency_key: 'usage-1',
  reference_id: 'generation-1', reason: 'Successful generation', actor_id: null,
  created_at: '2026-11-27T10:00:00.000Z', expires_at: '2026-12-01T00:00:00.000Z',
  ...overrides,
})

test('accepts a complete, tenant-bound backup snapshot', () => {
  const rows = validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow()] }, TENANT)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].idempotency_key, 'usage-1')
})

test('rejects incomplete, oversized and malformed snapshot envelopes', () => {
  assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 2, entries: [validRow()] }, TENANT), /incomplete/)
  assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow()] }, TENANT, 0), /incomplete/)
  assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow()] }, 'bad-tenant'), /incomplete/)
})

test('rejects foreign tenants and malformed row identities', () => {
  assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow({ tenant_id: OTHER })] }, TENANT), /cross-tenant/)
  assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow({ id: 'not-a-uuid' })] }, TENANT), /invalid entry/)
})

test('rejects unsupported entry types and buckets', () => {
  for (const patch of [{ entry_type: 'unknown' }, { bucket: 'mystery' }]) {
    assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow(patch)] }, TENANT), /invalid entry/)
  }
})

test('rejects duplicate ledger IDs and idempotency keys', () => {
  const first = validRow()
  const second = validRow({ id: 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab' })
  assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 2, entries: [first, second] }, TENANT), /duplicate/)
  assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 2, entries: [first, { ...second, idempotency_key: first.idempotency_key }] }, TENANT), /duplicate/)
})

test('rejects invalid month, amount, timestamps and bounded metadata', () => {
  for (const patch of [
    { month: '2026-13' }, { credits_delta: 0 }, { credits_delta: 1.5 },
    { created_at: 'not-a-date' }, { expires_at: 'not-a-date' }, { reason: 'x'.repeat(301) },
    { actor_id: 'x'.repeat(129) }, { task: 'x'.repeat(81) },
  ]) assert.throws(() => validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow(patch)] }, TENANT))
})

test('normalizes a valid restore snapshot to server-owned RPC fields', () => {
  const [row] = normalizeAiCreditLedgerRestoreEntries([{
    id: ID, type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11',
    idempotencyKey: 'usage-1', createdAt: '2026-11-27T10:00:00.000Z',
  }])
  assert.deepEqual(row, {
    entry_type: 'usage', bucket: 'included', credits_delta: -1, month: '2026-11',
    task: null, idempotency_key: 'usage-1', reference_id: null, reason: null,
    actor_id: null, created_at: '2026-11-27T10:00:00.000Z', expires_at: null,
  })
  assert.equal('tenant_id' in row, false)
})

test('rejects duplicate or invalid restore identities before a database request', () => {
  const entry = { id: ID, type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', idempotencyKey: 'same' }
  assert.throws(() => normalizeAiCreditLedgerRestoreEntries([entry, { ...entry }]), /duplicate/)
  assert.throws(() => normalizeAiCreditLedgerRestoreEntries([{ ...entry, id: 'bad' }]), /invalid entry/)
})

test('rejects oversized restore batches and invalid optional metadata', () => {
  assert.throws(() => normalizeAiCreditLedgerRestoreEntries(Array(10_001).fill({})), /at most 10000/)
  const entry = { id: ID, type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', idempotencyKey: 'ok', referenceId: 3 }
  assert.throws(() => normalizeAiCreditLedgerRestoreEntries([entry]), /invalid metadata/)
})

test('rejects impossible ledger event signs and bucket combinations', () => {
  for (const patch of [
    { entry_type: 'included_grant', bucket: 'included', credits_delta: -1 },
    { entry_type: 'included_grant', bucket: 'purchased', credits_delta: 1 },
    { entry_type: 'purchase', bucket: 'purchased', credits_delta: -1 },
    { entry_type: 'purchase', bucket: 'included', credits_delta: 1 },
    { entry_type: 'usage', credits_delta: 1 },
    { entry_type: 'expiration', credits_delta: 1 },
    { entry_type: 'expiration', bucket: 'unmetered', credits_delta: -1 },
    { entry_type: 'admin_adjustment', bucket: 'purchased', credits_delta: 1 },
  ]) {
    assert.throws(
      () => validateAiCreditLedgerBackupSnapshot({ total: 1, entries: [validRow(patch)] }, TENANT),
      /invalid event sign or bucket/,
    )
  }
  const refunds = normalizeAiCreditLedgerRestoreEntries([
    { id: ID, type: 'refund', bucket: 'purchased', creditsDelta: 2, month: '2026-11', idempotencyKey: 'refund-credit' },
    { id: 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab', type: 'refund', bucket: 'purchased', creditsDelta: -2, month: '2026-11', idempotencyKey: 'reverse-purchase-refund' },
  ])
  assert.equal(refunds.length, 2)
})
