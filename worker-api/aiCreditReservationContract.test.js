import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeAiCreditReservationInput,
  normalizeAiCreditReservationResult,
  normalizeAiCreditSettlementResult,
} from './aiCreditReservationContract.js';

const base = {
  month: '2026-11', task: 'cv', generationId: '123E4567-E89B-42D3-A456-426614174000',
  includedCredits: 50, priorUsageCredits: 2, enforcementEnabled: true, actorId: 'owner-1',
  entitlementSnapshotId: '223e4567-e89b-42d3-a456-426614174001',
  planId: 'free', planVersion: '2026-11-v1',
};

test('normalizes generation and entitlement UUIDs to canonical lowercase', () => {
  const value = normalizeAiCreditReservationInput(base);
  assert.equal(value.generationId, base.generationId.toLowerCase());
  assert.equal(value.entitlementSnapshotId, base.entitlementSnapshotId);
  assert.equal(value.planVersion, '2026-11-v1');
  assert.equal(value.ttlSeconds, 900);
});

test('rejects unversioned, malformed or out-of-range entitlement inputs', () => {
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, entitlementSnapshotId: 'snapshot' }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, planVersion: '' }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, month: '2026-13' }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, ttlSeconds: 30 }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, includedCredits: 1.5 }));
  assert.throws(() => normalizeAiCreditReservationInput({ ...base, enforcementEnabled: false }));
  assert.doesNotThrow(() => normalizeAiCreditReservationInput({ ...base, includedCredits: null, enforcementEnabled: false }));
});

test('accepts only durable reservation identities and known terminal states', () => {
  assert.equal(normalizeAiCreditReservationResult({
    allowed: true, status: 'reserved', reservationId: '323e4567-e89b-42d3-a456-426614174000', bucket: 'included',
  }).allowed, true);
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: true, status: 'reserved', bucket: 'included' }));
  assert.throws(() => normalizeAiCreditReservationResult({ allowed: false, status: 'unknown' }));
});

test('settlement results preserve release and commit state only', () => {
  assert.equal(normalizeAiCreditSettlementResult({ allowed: true, status: 'released' }).status, 'released');
  assert.equal(normalizeAiCreditSettlementResult({ allowed: true, status: 'committed' }).status, 'committed');
  assert.throws(() => normalizeAiCreditSettlementResult({ allowed: true, status: 'reserved' }));
});
