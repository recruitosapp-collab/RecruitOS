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


test('concurrent successful settlements append exactly one usage debit', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'settle-race' })
  const results = await Promise.all(Array.from({ length: 32 }, () => model.settle({ tenantId: A, generationId: 'settle-race', outcome: 'success' })))
  assert.equal(results.filter((entry) => entry.allowed && !entry.duplicate).length, 1)
  assert.equal(results.filter((entry) => entry.allowed && entry.duplicate).length, 31)
  assert.equal((await model.snapshot(A)).ledger.filter((entry) => entry.idempotencyKey === 'ai-generation:settle-race').length, 1)
})

test('success and failure racing for one reservation produce one terminal outcome', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'outcome-race' })
  const results = await Promise.all([
    model.settle({ tenantId: A, generationId: 'outcome-race', outcome: 'success' }),
    model.settle({ tenantId: A, generationId: 'outcome-race', outcome: 'failure' }),
  ])
  assert.equal(results.filter((entry) => entry.allowed && !entry.duplicate).length, 1)
  const state = await model.snapshot(A)
  const reservation = state.reservations.find((entry) => entry.generationId === 'outcome-race')
  assert.ok(['committed', 'released'].includes(reservation.status))
  assert.equal(state.ledger.filter((entry) => entry.idempotencyKey === 'ai-generation:outcome-race').length, reservation.status === 'committed' ? 1 : 0)
})

test('backup and reservation serialize at one tenant boundary', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  const reserve = model.reserve({ tenantId: A, generationId: 'before-backup' })
  const backup = model.exportBackupLedger(A)
  assert.equal((await reserve).allowed, true)
  await assert.rejects(backup, /active generation reservations/)
})

test('backup snapshot completes before a later reservation without including in-flight state', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  const backup = model.exportBackupLedger(A)
  const reserve = model.reserve({ tenantId: A, generationId: 'after-backup' })
  assert.equal((await backup).length, 1)
  assert.equal((await reserve).allowed, true)
})

test('settlement rejects a pre-existing ledger entry with mismatched month, actor or expiry', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1)
  await model.reserve({ tenantId: A, generationId: 'metadata-mismatch', month: '2026-11', actorId: 'owner-a', creditExpiresAt: '2026-12-01T00:00:00.000Z' })
  const before = await model.snapshot(A)
  await assert.rejects(model.settle({ tenantId: A, generationId: 'metadata-mismatch', outcome: 'success', existingLedgerEntryForTest: { month: '2026-12' } }), /conflicts with its reservation/)
  assert.deepEqual(await model.snapshot(A), before)
  for (const field of ['actorId', 'expiresAt', 'task', 'referenceId']) {
    const patch = field === 'actorId' ? { actorId: 'owner-b' } : field === 'expiresAt' ? { expiresAt: null } : field === 'task' ? { task: 'jd' } : { referenceId: 'other-generation' }
    await assert.rejects(model.settle({ tenantId: A, generationId: 'metadata-mismatch', outcome: 'success', existingLedgerEntryForTest: patch }), /conflicts with its reservation/)
    assert.deepEqual(await model.snapshot(A), before)
  }
})

test('independent tenant reservation queues do not share ledger state', async () => {
  const { model } = setup(); await Promise.all([model.seedIncludedCredit(A, 1), model.seedIncludedCredit(B, 1)])
  const results = await Promise.all([
    model.reserve({ tenantId: A, generationId: 'same-key' }),
    model.reserve({ tenantId: B, generationId: 'same-key' }),
  ])
  assert.deepEqual(results.map((entry) => entry.allowed), [true, true])
  assert.equal((await model.snapshot(A)).reservations.length, 1)
  assert.equal((await model.snapshot(B)).reservations.length, 1)
})

test('backup replay rejects a changed immutable creation timestamp', async () => {
  const { model } = setup(); await model.seedIncludedCredit(A, 1, { idempotencyKey: 'created-at-key' })
  const before = await model.snapshot(A)
  await assert.rejects(model.restoreBackupLedger(A, [
    { ...before.ledger[0], createdAt: before.ledger[0].createdAt + 1 },
  ]), /conflicts with existing immutable history/)
  assert.deepEqual(await model.snapshot(A), before)
})
