import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRequirementRegistryRecord } from './requirementRegistryDetailQuery.js';

const eventId = '00000000-0000-4000-8000-000000000001';
const validRow = {
  id: 'req-1',
  recordCode: 'REQ-001',
  title: 'Sales Development Representative',
  clientId: 'client-1',
  client: 'Acme India',
  agreementId: null,
  agreementVersion: null,
  agreementName: '',
  status: 'Open',
  priority: 'High',
  location: 'Bengaluru',
  openings: 2,
  skills: ['SaaS', 'Outbound'],
  minExperience: 1,
  maxExperience: 4,
  salaryMinMinor: '50000000',
  salaryMaxMinor: '90000000',
  currency: 'INR',
  billingTerms: '8.33%',
  tatDays: 30,
  dueDate: '2026-12-31',
  description: 'Own outbound prospecting and pipeline generation.',
  recruiterId: 'recruiter-1',
  accountManagerId: 'manager-1',
  candidateSubmissionCount: 4,
  interviewCount: 2,
  history: [{
    eventId,
    type: 'status_changed',
    fromStatus: 'In Progress',
    toStatus: 'Open',
    changedFields: ['status'],
    occurredAt: '2026-11-28T10:00:00.000Z',
  }],
  createdAt: '2026-11-01T09:00:00.000Z',
  updatedAt: '2026-11-28T10:00:00.000Z',
};

test('normalizes one requirement detail and retains only allowlisted history metadata', () => {
  const result = normalizeRequirementRegistryRecord({ projection_ready: true, total: 1, rows: [{
    ...validRow,
    actorId: 'must-not-leak',
    eventSnapshot: { before: { private: true } },
    history: [{ ...validRow.history[0], actorId: 'must-not-leak', eventSnapshot: { private: true } }],
  }] });
  assert.equal(result.projectionReady, true);
  assert.equal(result.record.id, 'req-1');
  assert.equal(result.record.description, validRow.description);
  assert.equal(result.record.salaryMinMinor, '50000000');
  assert.equal(result.record.history[0].eventId, eventId);
  assert.equal(result.record.history[0].actorId, undefined);
  assert.equal(result.record.history[0].eventSnapshot, undefined);
  assert.equal(result.record.actorId, undefined);
  assert.equal(result.record.eventSnapshot, undefined);
});

test('accepts only an empty explicit incomplete-projection marker', () => {
  assert.deepEqual(
    normalizeRequirementRegistryRecord({ projection_ready: false, total: 0, rows: [] }),
    { projectionReady: false, record: null },
  );
  assert.throws(
    () => normalizeRequirementRegistryRecord({ projection_ready: false, total: 1, rows: [validRow] }),
    /inconsistent compatibility marker/i,
  );
});

test('distinguishes a complete projection with a missing requirement', () => {
  assert.deepEqual(
    normalizeRequirementRegistryRecord({ projection_ready: true, total: 0, rows: [] }),
    { projectionReady: true, record: null },
  );
});

test('rejects duplicate, oversized or malformed detail envelopes', () => {
  assert.throws(() => normalizeRequirementRegistryRecord({ projection_ready: true, total: 2, rows: [validRow, validRow] }), /record count/i);
  assert.throws(() => normalizeRequirementRegistryRecord({ projection_ready: true, total: 1, rows: [validRow, validRow] }), /record count/i);
  assert.throws(() => normalizeRequirementRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...validRow, history: new Array(51).fill(validRow.history[0]) }] }), /history/i);
  assert.throws(() => normalizeRequirementRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...validRow, dueDate: '2026-02-30' }] }), /due date/i);
  assert.throws(() => normalizeRequirementRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...validRow, skills: [''] }] }), /skills/i);
});
