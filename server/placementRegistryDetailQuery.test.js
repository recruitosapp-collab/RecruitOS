import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePlacementRegistryRecord } from './placementRegistryDetailQuery.js';

const base = {
  id: 'placement-1',
  record_code: 'PLC-001',
  candidate_id: 'candidate-1',
  candidate_code: 'CAN-001',
  client_id: 'client-1',
  client_name: 'Acme India',
  requirement_id: 'req-1',
  role: 'Sales Development Representative',
  recruiter_id: 'recruiter-1',
  vendor_id: null,
  status: 'Joined',
  offered_ctc: 900000,
  placement_fee: 74970,
  currency: 'INR',
  offer_date: '2026-11-01',
  joining_date: '2026-11-15',
  guarantee_days: 90,
  guarantee_until: '2027-02-13',
  offer_checklist: [{ id: 'id-proof', label: 'Identity proof', required: true, done: true, completed_at: '2026-11-02T10:00:00Z' }],
  offer_checklist_history: [{
    event_id: '00000000-0000-4000-8000-000000000001',
    document_id: 'id-proof', action: 'document_completed', label: 'Identity proof',
    occurred_at: '2026-11-02T10:00:00Z',
  }],
  replacement_case_status: 'Not applicable',
  replacement_case_id: null,
  replacement_reported_at: null,
  replacement_opened_at: null,
  replacement_closed_at: null,
  replacement_case_history: [],
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-15T10:00:00Z',
};

test('normalizes a tenant placement detail without candidate PII', () => {
  const result = normalizePlacementRegistryRecord({ projection_ready: true, record: base });
  assert.equal(result.projectionReady, true);
  assert.equal(result.record.placementCode, 'PLC-001');
  assert.equal(result.record.candidateId, 'candidate-1');
  assert.equal(result.record.candidateName, undefined);
  assert.equal(result.record.offeredCtc, 900000);
  assert.equal(result.record.placementFee, 74970);
  assert.equal(result.record.offerChecklistHistory[0].eventId, '00000000-0000-4000-8000-000000000001');
});

test('includes candidate name only when the server explicitly authorizes PII', () => {
  const result = normalizePlacementRegistryRecord({
    projection_ready: true,
    record: { ...base, candidate_name: 'A Candidate' },
  }, { includeCandidatePii: true });
  assert.equal(result.record.candidateName, 'A Candidate');
});

test('rejects candidate name returned by the database when PII was not authorized', () => {
  assert.throws(() => normalizePlacementRegistryRecord({
    projection_ready: true, record: { ...base, candidate_name: 'A Candidate' },
  }), /unauthorized candidate PII/);
});

test('rejects a missing candidate name when the PII projection was requested', () => {
  assert.throws(() => normalizePlacementRegistryRecord({
    projection_ready: true, record: base,
  }, { includeCandidatePii: true }), /missing authorized candidate PII/);
});

test('accepts only an empty explicit incomplete-projection marker', () => {
  assert.deepEqual(normalizePlacementRegistryRecord({ projection_ready: false, record: null }), {
    projectionReady: false, record: null,
  });
  assert.throws(() => normalizePlacementRegistryRecord({ projection_ready: false, record: base }), /incomplete projection marker/);
  assert.throws(() => normalizePlacementRegistryRecord({ projection_ready: false, rows: [] }), /RPC envelope/);
});

test('rejects unknown source snapshot and private actor fields instead of projecting them', () => {
  assert.throws(() => normalizePlacementRegistryRecord({
    projection_ready: true, record: { ...base, snapshot: { private: true } },
  }), /record fields/);
  assert.throws(() => normalizePlacementRegistryRecord({
    projection_ready: true, record: { ...base, offer_checklist_history: [{ ...base.offer_checklist_history[0], actor_name: 'Private Actor' }] },
  }), /offer checklist history row/);
});

test('rejects duplicate checklist ids and invalid completion state', () => {
  assert.throws(() => normalizePlacementRegistryRecord({
    projection_ready: true, record: { ...base, offer_checklist: [base.offer_checklist[0], base.offer_checklist[0]] },
  }), /duplicate offer checklist item/);
  assert.throws(() => normalizePlacementRegistryRecord({
    projection_ready: true, record: { ...base, offer_checklist: [{ id: 'x', label: 'X', required: true, done: true, completed_at: null }] },
  }), /offer checklist completion state/);
});

test('rejects invalid amounts, currencies, dates and lifecycle statuses', () => {
  for (const patch of [
    { offered_ctc: -1 },
    { placement_fee: 1.001 },
    { currency: 'INR₹' },
    { joining_date: '2026-02-30' },
    { status: 'Unknown' },
    { replacement_case_status: 'Unknown' },
    { guarantee_days: 4000 },
  ]) {
    assert.throws(() => normalizePlacementRegistryRecord({ projection_ready: true, record: { ...base, ...patch } }));
  }
});

test('sanitizes replacement history to status transitions and timestamps only', () => {
  const result = normalizePlacementRegistryRecord({
    projection_ready: true,
    record: {
      ...base,
      replacement_case_status: 'Reported',
      replacement_case_id: 'CASE-1',
      replacement_reported_at: '2026-11-20',
      replacement_opened_at: '2026-11-20T10:00:00Z',
      replacement_case_history: [{
        event_id: '00000000-0000-4000-8000-000000000002',
        action: 'reported', from_status: 'Not applicable', to_status: 'Reported',
        occurred_at: '2026-11-20T10:00:00Z',
      }],
    },
  });
  assert.deepEqual(result.record.replacementCaseHistory[0], {
    eventId: '00000000-0000-4000-8000-000000000002',
    action: 'reported',
    fromStatus: 'Not applicable',
    toStatus: 'Reported',
    occurredAt: '2026-11-20T10:00:00Z',
  });
});
