import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCandidateRegistryRecord } from './candidateRegistryDetailQuery.js';
const eventId = '00000000-0000-4000-8000-000000000001';
const baseRow = {
  id: 'candidate-1', recordCode: 'CND-00001', role: 'Software Engineer', experience: '5 years',
  status: 'Sourced', source: 'Direct', recruiterId: 'recruiter-1', vendorId: null,
  skills: ['Node.js', 'PostgreSQL'], consentStatus: 'Not captured', consentDate: null,
  needsReview: false, history: [{ eventId, action: 'created', changedFields: ['recordCode', 'name', 'skills'], occurredAt: '2026-11-28T10:00:00.000Z' }],
  createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
};
const pii = {
  name: 'A Candidate', email: 'candidate@example.test', phone: '+919876543210', location: 'Delhi',
  workHistory: ['Engineer at Example'], education: ['B.Tech'], consentWithdrawnAt: null, retentionUntil: null,
};
test('candidate detail normalizes the non-PII projection', () => {
  const result = normalizeCandidateRegistryRecord({ projection_ready: true, total: 1, rows: [baseRow] });
  assert.equal(result.record.id, 'candidate-1');
  assert.deepEqual(result.record.skills, ['Node.js', 'PostgreSQL']);
  assert.equal(result.record.name, undefined);
  assert.equal(result.record.history[0].eventId, eventId);
});
test('candidate detail accepts extended profile fields only with the PII scope', () => {
  const result = normalizeCandidateRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...baseRow, ...pii }] }, { includePii: true });
  assert.equal(result.record.name, 'A Candidate');
  assert.deepEqual(result.record.workHistory, ['Engineer at Example']);
});
test('candidate detail rejects PII returned without the PII scope', () => {
  assert.throws(() => normalizeCandidateRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...baseRow, ...pii }] }), /authorized projection/i);
});
test('candidate detail preserves only an explicit empty incomplete marker', () => {
  assert.deepEqual(normalizeCandidateRegistryRecord({ projection_ready: false, total: 0, rows: [] }), { projectionReady: false, record: null });
  assert.throws(() => normalizeCandidateRegistryRecord({ projection_ready: false, total: 1, rows: [baseRow] }), /inconsistent compatibility marker/i);
});
test('candidate detail rejects duplicate records and invalid lifecycle fields', () => {
  assert.throws(() => normalizeCandidateRegistryRecord({ projection_ready: true, total: 2, rows: [baseRow, baseRow] }), /record count/i);
  assert.throws(() => normalizeCandidateRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...baseRow, status: 'Unknown' }] }), /identity or lifecycle/i);
});
test('candidate detail rejects actor metadata and unknown history fields', () => {
  assert.throws(() => normalizeCandidateRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...baseRow, history: [{ ...baseRow.history[0], actorName: 'Private Actor' }] }] }), /history contains an invalid event/i);
});
test('candidate detail rejects malformed dates and unbounded arrays', () => {
  assert.throws(() => normalizeCandidateRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...baseRow, consentDate: '2026-02-30' }] }), /invalid date/i);
  assert.throws(() => normalizeCandidateRegistryRecord({ projection_ready: true, total: 1, rows: [{ ...baseRow, skills: Array(51).fill('Skill') }] }), /invalid skills/i);
});
