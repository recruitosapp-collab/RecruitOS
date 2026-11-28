import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeInterviewRegistryRecord } from './interviewRegistryDetailQuery.js';

const eventId = '00000000-0000-4000-8000-000000000001';
const baseRow = {
  id: 'interview-1', recordCode: 'INT-00001', candidateId: 'candidate-1', candidateCode: 'CND-00001',
  requirementId: 'requirement-1', clientId: 'client-1', client: 'Example Client',
  role: 'Software Engineer', round: 'Technical Round 1', date: '2026-11-29', time: '10:30',
  timeZone: 'Asia/Kolkata', durationMinutes: 60, startAtUtc: '2026-11-29T05:00:00.000Z',
  endAtUtc: '2026-11-29T06:00:00.000Z', type: 'Video', interviewer: 'Hiring Manager',
  meetingLink: 'https://meet.example.test/interview', status: 'Scheduled', outcome: '',
  feedback: '', followUpDate: null, cancelReason: '',
  history: [{ eventId, action: 'scheduled', changedFields: ['candidateId', 'date', 'time', 'status'], occurredAt: '2026-11-28T10:00:00.000Z' }],
  createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
};
const envelope = (row = baseRow) => ({ projection_ready: true, total: 1, rows: [row] });

test('normalizes interview detail without candidate name by default', () => {
  const result = normalizeInterviewRegistryRecord(envelope());
  assert.equal(result.projectionReady, true);
  assert.equal(result.record.id, 'interview-1');
  assert.equal(result.record.candidate, undefined);
  assert.equal(result.record.history[0].eventId, eventId);
});

test('includes candidate name only when candidate PII is authorized', () => {
  const result = normalizeInterviewRegistryRecord(envelope({ ...baseRow, candidate: 'A Candidate' }), { includeCandidatePii: true });
  assert.equal(result.record.candidate, 'A Candidate');
});

test('rejects candidate name returned without the candidate PII scope', () => {
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({ ...baseRow, candidate: 'A Candidate' })), /authorized projection/i);
});

test('rejects a missing candidate name when the PII projection was requested', () => {
  assert.throws(() => normalizeInterviewRegistryRecord(envelope(), { includeCandidatePii: true }), /authorized projection/i);
});

test('accepts only an empty explicit incomplete-projection marker', () => {
  assert.deepEqual(normalizeInterviewRegistryRecord({ projection_ready: false, total: 0, rows: [] }), { projectionReady: false, record: null });
  assert.throws(() => normalizeInterviewRegistryRecord({ projection_ready: false, total: 1, rows: [baseRow] }), /inconsistent compatibility marker/i);
});

test('returns a complete-projection not-found marker without inventing a record', () => {
  assert.deepEqual(normalizeInterviewRegistryRecord({ projection_ready: true, total: 0, rows: [] }), { projectionReady: true, record: null });
});

test('rejects invalid schedule intervals, calendar dates and lifecycle combinations', () => {
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({ ...baseRow, endAtUtc: '2026-11-29T05:30:00.000Z' })), /UTC interval/i);
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({ ...baseRow, date: '2026-02-30' })), /invalid date/i);
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({ ...baseRow, status: 'Completed', outcome: '' })), /lifecycle state|status and outcome/i);
});

test('rejects actor identifiers, snapshots and free-form history fields', () => {
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({
    ...baseRow,
    history: [{ ...baseRow.history[0], actorName: 'Private Actor' }],
  })), /history contains an invalid event/i);
});

test('rejects duplicate history event identifiers and unknown changed fields', () => {
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({
    ...baseRow,
    history: [baseRow.history[0], baseRow.history[0]],
  })), /history contains an invalid event/i);
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({
    ...baseRow,
    history: [{ ...baseRow.history[0], changedFields: ['privateNote'] }],
  })), /history contains an invalid event/i);
});

test('rejects invalid meeting links, unknown response keys and oversized history', () => {
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({ ...baseRow, meetingLink: 'javascript:alert(1)' })), /meeting link/i);
  assert.throws(() => normalizeInterviewRegistryRecord({ ...envelope(), debug: true }), /invalid response/i);
  assert.throws(() => normalizeInterviewRegistryRecord(envelope({ ...baseRow, history: Array(51).fill(baseRow.history[0]) })), /history is invalid/i);
});
