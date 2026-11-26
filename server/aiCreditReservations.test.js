import test from 'node:test'
import assert from 'node:assert/strict'
import { createAiCreditReservation, getAiCreditReservationState, settleAiCreditReservation, refundAiCreditReservation, reconcileAiCreditReservations, listAiCreditRefundHistory } from './aiCreditReservations.js'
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

test('refund history includes settled and refunded generations only, newest first, without sensitive ledger fields', () => {
  let sequence = 0;
  const idFactory = () => 'refund-history-' + (++sequence);
  let ledger = [];
  const createSettled = (generationId, task, timestamp) => {
    const at = new Date(timestamp);
    ledger = createAiCreditReservation({
      ledger, month: '2026-11', task, generationId, credits: 1,
      includedCredits: 20, priorUsageCredits: 0, enforcementEnabled: true,
      at, idFactory,
    }).ledger;
    ledger = settleAiCreditReservation({ ledger, generationId, at, idFactory }).ledger;
  };

  createSettled('generation-a', 'cv', '2026-11-24T10:00:00.000Z');
  createSettled('generation-b', 'jd', '2026-11-25T10:00:00.000Z');
  ledger = refundAiCreditReservation({
    ledger, generationId: 'generation-b', reason: 'Duplicate test generation',
    actorId: 'owner-1', at: new Date('2026-11-26T10:00:00.000Z'), idFactory,
  }).ledger;
  ledger = createAiCreditReservation({
    ledger, month: '2026-11', task: 'email', generationId: 'generation-c', credits: 1,
    includedCredits: 20, priorUsageCredits: 0, enforcementEnabled: true,
    at: new Date('2026-11-26T11:00:00.000Z'), idFactory,
  }).ledger;

  const history = listAiCreditRefundHistory(ledger);
  assert.equal(history.total, 2);
  assert.deepEqual(history.items.map((row) => [row.generationId, row.status]), [
    ['generation-b', 'refunded'],
    ['generation-a', 'settled'],
  ]);
  assert.equal(history.items[0].refundedAt, '2026-11-26T10:00:00.000Z');
  assert.equal(history.items[1].refundedAt, null);
  for (const row of history.items) {
    assert.equal('reason' in row, false);
    assert.equal('actorId' in row, false);
    assert.equal('idempotencyKey' in row, false);
  }
});

test('refund history pagination is bounded and reports whether more rows exist', () => {
  let sequence = 0;
  const idFactory = () => 'refund-page-' + (++sequence);
  let ledger = [];
  for (let index = 0; index < 3; index += 1) {
    const generationId = 'generation-page-' + index;
    const at = new Date(Date.UTC(2026, 10, 20 + index));
    ledger = createAiCreditReservation({
      ledger, month: '2026-11', task: 'cv', generationId, credits: 1,
      includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true,
      at, idFactory,
    }).ledger;
    ledger = settleAiCreditReservation({ ledger, generationId, at, idFactory }).ledger;
  }
  const first = listAiCreditRefundHistory(ledger, { limit: 2, offset: 0 });
  const second = listAiCreditRefundHistory(ledger, { limit: 2, offset: 2 });
  assert.equal(first.items.length, 2);
  assert.equal(first.hasMore, true);
  assert.equal(second.items.length, 1);
  assert.equal(second.hasMore, false);
  assert.equal(second.offset, 2);
  assert.throws(() => listAiCreditRefundHistory(ledger, { limit: 0 }), /limit must be between/);
  assert.throws(() => listAiCreditRefundHistory(ledger, { limit: 101 }), /limit must be between/);
  assert.throws(() => listAiCreditRefundHistory(ledger, { offset: 10_001 }), /offset is invalid/);
});
