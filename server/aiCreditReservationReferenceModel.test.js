import test from 'node:test'
import assert from 'node:assert/strict'
import { AiCreditReservationReferenceModel as Model } from './aiCreditReservationReferenceModel.js'

const A = 'tenant-a'
const B = 'tenant-b'
function setup() {
  let time = 1_000_000
  return { model: new Model({ now: () => time }), advance: (ms) => { time += ms } }
}

 test('concurrent reservations never exceed the included balance', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 7)
  const results = await Promise.all(Array.from({ length: 40 }, (_, i) => model.reserve({ tenantId: A, generationId: `g-${i}` })))
  assert.equal(results.filter((x) => x.allowed).length, 7)
  assert.equal(results.filter((x) => x.blocked).length, 33)
  assert.equal((await model.snapshot(A)).reservations.filter((x) => x.status === 'reserved').length, 7)
})

test('concurrent retries of one generation key create one reservation', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 3)
  const results = await Promise.all(Array.from({ length: 25 }, () => model.reserve({ tenantId: A, generationId: 'same' })))
  assert.equal(results.filter((x) => x.allowed).length, 1)
  assert.equal(results.filter((x) => x.duplicate).length, 24)
  assert.equal((await model.snapshot(A)).reservations.length, 1)
})

test('expiry releases reserved capacity before the next authorization', async () => {
  const { model, advance } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'old', ttlMs: 60_000 }); advance(60_001)
  assert.equal((await model.reserve({ tenantId: A, generationId: 'new' })).allowed, true)
  assert.equal((await model.snapshot(A)).reservations[0].status, 'expired')
})

test('failed generation releases without a usage debit', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'failed' })
  assert.equal((await model.settle({ tenantId: A, generationId: 'failed', outcome: 'failure' })).status, 'released')
  assert.equal((await model.snapshot(A)).ledger.filter((x) => x.type === 'usage').length, 0)
  assert.equal((await model.reserve({ tenantId: A, generationId: 'retry' })).allowed, true)
})

test('successful settlement appends one debit and duplicate settlement is idempotent', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'success' })
  assert.equal((await model.settle({ tenantId: A, generationId: 'success', outcome: 'success' })).status, 'committed')
  assert.equal((await model.settle({ tenantId: A, generationId: 'success', outcome: 'success' })).duplicate, true)
  const state = await model.snapshot(A)
  assert.equal(state.ledger.filter((x) => x.idempotencyKey === 'ai-generation:success').length, 1)
})

test('committed generation key cannot be reserved again', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 2)
  await model.reserve({ tenantId: A, generationId: 'no-replay' })
  await model.settle({ tenantId: A, generationId: 'no-replay', outcome: 'success' })
  const replay = await model.reserve({ tenantId: A, generationId: 'no-replay' })
  assert.equal(replay.allowed, false); assert.equal(replay.status, 'committed')
})

test('identical generation keys remain isolated by tenant', async () => {
  const { model } = setup(); await Promise.all([model.seedIncludedCredit(A, 1), model.seedIncludedCredit(B, 1)])
  const results = await Promise.all([A, B].map((tenantId) => model.reserve({ tenantId, generationId: 'shared' })))
  assert.deepEqual(results.map((x) => x.allowed), [true, true])
  await Promise.all([A, B].map((tenantId) => model.settle({ tenantId, generationId: 'shared', outcome: 'success' })))
  assert.equal((await model.snapshot(A)).ledger.filter((x) => x.type === 'usage').length, 1)
  assert.equal((await model.snapshot(B)).ledger.filter((x) => x.type === 'usage').length, 1)
})

test('transaction rollback leaves reservation and append-only ledger unchanged', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'rollback' })
  const before = await model.snapshot(A)
  await assert.rejects(model.settle({ tenantId: A, generationId: 'rollback', outcome: 'success', faultAfterLedgerInsert: true }), /Injected transaction failure/)
  assert.deepEqual(await model.snapshot(A), before)
})

test('backup export blocks active reservations and exports settled ledger only', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'backup' })
  await assert.rejects(model.exportBackupLedger(A), /active generation reservations/)
  await model.settle({ tenantId: A, generationId: 'backup', outcome: 'success' })
  const entries = await model.exportBackupLedger(A)
  assert.equal(entries.some((x) => x.idempotencyKey === 'ai-generation:backup'), true)
  assert.equal(entries.some((x) => 'status' in x || 'generationId' in x), false)
})

test('restore blocks active target reservations without changing history', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1, { idempotencyKey: 'source-grant' })
  await model.reserve({ tenantId: A, generationId: 'source' }); await model.settle({ tenantId: A, generationId: 'source', outcome: 'success' })
  const backup = await model.exportBackupLedger(A)
  await model.seedIncludedCredit(B, 1, { idempotencyKey: 'target-grant' }); await model.reserve({ tenantId: B, generationId: 'target-active' })
  const before = await model.snapshot(B)
  await assert.rejects(model.restoreBackupLedger(B, backup), /active generation reservations/)
  assert.deepEqual(await model.snapshot(B), before)
})

test('restore is idempotent, restores ledger only, and never restores reservation rows', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1, { idempotencyKey: 'source-grant' })
  await model.reserve({ tenantId: A, generationId: 'source' }); await model.settle({ tenantId: A, generationId: 'source', outcome: 'success' })
  const backup = await model.exportBackupLedger(A)
  const first = await model.restoreBackupLedger(B, backup); const retry = await model.restoreBackupLedger(B, backup)
  assert.equal(first.imported, 2); assert.equal(retry.skipped, 2)
  const restored = await model.snapshot(B)
  assert.equal(restored.reservations.length, 0); assert.equal(restored.ledger.filter((x) => x.type === 'usage').length, 1)
})

test('conflicting backup replay rolls back the entire import', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1, { idempotencyKey: 'existing' })
  const before = await model.snapshot(A)
  await assert.rejects(model.restoreBackupLedger(A, [
    { type: 'usage', bucket: 'included', creditsDelta: -1, idempotencyKey: 'new', referenceId: 'g1' },
    { type: 'usage', bucket: 'included', creditsDelta: -2, idempotencyKey: 'existing', referenceId: 'g2' },
  ]), /conflicts with existing immutable history/)
  assert.deepEqual(await model.snapshot(A), before)
})
