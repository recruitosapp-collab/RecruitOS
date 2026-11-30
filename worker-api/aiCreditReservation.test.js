import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getAiUsageMonth,
  normalizeAiCreditReservationInput,
  normalizeAiCreditReservationResult,
  normalizeAiCreditSettlementResult,
} from './aiCreditReservation.js';

const generationId = '123e4567-e89b-42d3-a456-426614174000';
const snapshotId = '323e4567-e89b-42d3-a456-426614174000';
const reservationId = 'a7f4c8d1-2e3b-4a5c-8d9e-0123456789ab';

test('normalizes a reservation against an immutable plan snapshot', () => {
  const result = normalizeAiCreditReservationInput({
    month: '2026-11', task: 'cv', generationId, snapshotId, planId: 'free', planVersion: 'free:1',
    includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true, actorId: 'owner-1',
  });
  assert.equal(result.snapshotId, snapshotId);
  assert.equal(result.planVersion, 'free:1');
  assert.equal(result.ttlSeconds, 900);
});

test('rejects missing or malformed entitlement snapshot identity', () => {
  const base = { month: '2026-11', task: 'jd', generationId, snapshotId, planId: 'free', planVersion: 'free:1', includedCredits: null, enforcementEnabled: false };
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, snapshotId: 'not-a-uuid' }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, planVersion: '' }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, includedCredits: 1.5 }));
});

test('rejects invalid generation/task/month and unsafe credit counters', () => {
  const base = { month: '2026-11', task: 'cv', generationId, snapshotId, planId: 'free', planVersion: 'free:1', includedCredits: 10, priorUsageCredits: 0, enforcementEnabled: true };
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, task: 'delete' }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, month: '2026-13' }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, priorUsageCredits: Number.MAX_SAFE_INTEGER + 1 }));
});

test('normalizes all supported FIFO reservation buckets and rejects contradictory results', () => {
  assert.equal(normalizeAiCreditReservationResult({ allowed: true, status: 'reserved', reservationId, bucket: 'included' }).allowed, true);
  assert.equal(normalizeAiCreditReservationResult({ allowed: true, status: 'reserved', reservationId, bucket: 'purchased' }).bucket, 'purchased');
  assert.equal(normalizeAiCreditReservationResult({ allowed: true, status: 'reserved', reservationId, bucket: 'admin' }).bucket, 'admin');
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: true, duplicate: true, status: 'reserved', reservationId, bucket: 'included' }));
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: true, status: 'committed', reservationId, bucket: 'included' }));
});

test('normalizes terminal settlement states and rejects malformed responses', () => {
  assert.equal(normalizeAiCreditSettlementResult({ allowed: true, status: 'released' }).status, 'released');
  assert.equal(normalizeAiCreditSettlementResult({ allowed: true, status: 'committed' }).status, 'committed');
  assert.throws(() => normalizeAiCreditSettlementResult({ allowed: true, status: 'pending' }));
});

test('uses UTC month and rejects invalid clocks', () => {
  assert.equal(getAiUsageMonth(new Date('2026-11-30T23:59:59.000Z')), '2026-11');
  assert.throws(() => getAiUsageMonth(new Date('invalid')));
});
