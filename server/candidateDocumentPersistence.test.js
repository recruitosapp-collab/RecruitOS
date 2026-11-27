import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCandidateDocumentWorkflowPayload,
  hasCandidateDocumentChanges,
  normalizeCandidateDocumentLinks,
} from './candidateDocumentPersistence.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const actor = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner' };
const at = '2026-11-27T00:00:00.000Z';
const key = 'a1c5e3d0-5b2a-4d4e-8f10-112233445566';
const candidate = { id: 'candidate-1', name: 'Asha Rao', retentionUntil: '2027-01-31' };
const document = (overrides = {}) => ({
  id: 'cv-1',
  title: 'Asha Rao CV',
  type: 'Candidate CV',
  relatedRecordType: 'Candidates',
  relatedRecordId: 'candidate-1',
  candidateId: 'candidate-1',
  candidateIds: ['candidate-1'],
  privateFile: true,
  privateFileKey: key,
  contentSha256: 'a'.repeat(64),
  mimeType: 'application/pdf',
  fileSize: 1024,
  ...overrides,
});
const build = (before, after, extra = {}) => buildCandidateDocumentWorkflowPayload({
  tenantId, expectedDocuments: before, documents: after, candidates: [candidate], actor, at,
  auditEvents: [{ id: 'audit-1', entityType: 'Document', entityId: 'cv-1', actorId: actor.id, at }],
  idFactory: () => 'b1c5e3d0-5b2a-4d4e-8f10-112233445566',
  ...extra,
});

test('normalizes a legacy candidate CV link only when one candidate is unambiguous', () => {
  const [normalized] = normalizeCandidateDocumentLinks([
    { id: 'cv-1', title: 'CV', type: 'Candidate CV', candidate: 'Asha Rao' },
  ], [candidate]);
  assert.equal(normalized.relatedRecordType, 'Candidates');
  assert.equal(normalized.relatedRecordId, candidate.id);
  assert.deepEqual(normalized.candidateIds, [candidate.id]);
});

test('rejects ambiguous, missing and cross-record candidate CV links', () => {
  assert.throws(() => normalizeCandidateDocumentLinks([
    { id: 'cv-1', title: 'CV', type: 'Candidate CV', candidate: 'Asha Rao' },
  ], [candidate, { ...candidate, id: 'candidate-2' }]), /exactly one candidate/i);
  assert.throws(() => normalizeCandidateDocumentLinks([
    { id: 'cv-1', title: 'CV', type: 'Candidate CV', relatedRecordType: 'Vendors', relatedRecordId: 'vendor-1' },
  ], [candidate]), /not another record type/i);
  assert.throws(() => normalizeCandidateDocumentLinks([
    { id: 'cv-1', title: 'CV', type: 'Candidate CV', relatedRecordType: 'Candidates', relatedRecordId: 'missing' },
  ], [candidate]), /exactly once/i);
});

test('builds tenant-bound candidate document rows and field-name-only upload events', () => {
  const payload = build(null, [document()]);
  assert.equal(payload.p_tenant_id, tenantId);
  assert.equal(payload.p_documents[0].relatedRecordId, candidate.id);
  assert.equal(payload.p_candidate_documents[0].document_id, 'cv-1');
  assert.equal(payload.p_candidate_documents[0].candidate_record_id, candidate.id);
  assert.equal(payload.p_candidate_documents[0].private_file_key, key);
  assert.equal(payload.p_candidate_documents[0].content_sha256, 'a'.repeat(64));
  assert.equal(payload.p_candidate_documents[0].retention_until, candidate.retentionUntil);
  assert.equal(payload.p_document_events[0].action, 'uploaded');
  assert.deepEqual(payload.p_document_events[0].changed_fields, ['candidate', 'file', 'type']);
  assert.equal(JSON.stringify(payload.p_document_events).includes('Asha Rao'), false);
});

test('rejects reassignment and replacement of an existing candidate CV file', () => {
  assert.throws(() => build([document()], [document({ relatedRecordId: 'candidate-2', candidateId: 'candidate-2', candidateIds: ['candidate-2'] })], {
    candidates: [candidate, { id: 'candidate-2', name: 'Second Candidate' }],
  }), /cannot be reassigned/i);
  assert.throws(() => build([document()], [document({ privateFileKey: 'c1c5e3d0-5b2a-4d4e-8f10-112233445566' })]), /file identity is immutable/i);
  assert.throws(() => build([document()], [document({ fileData: 'data:application/pdf;base64,QQ==' })]), /file content is immutable/i);
});

test('creates an append-only tombstone event when a candidate CV is removed', () => {
  const payload = build([document()], []);
  assert.equal(payload.p_candidate_documents[0].deleted_at, at);
  assert.equal(payload.p_candidate_documents[0].deleted_by, actor.id);
  assert.equal(payload.p_document_events[0].action, 'deleted');
  assert.equal(payload.p_document_events[0].metadata.storageCleanupRequired, true);
});

test('records retention review and reopen as distinct auditable actions', () => {
  const reviewed = document({
    retentionStatus: 'Reviewed',
    retentionReviewAt: at,
    retentionReviewBy: actor.id,
    retentionReason: 'Owner completed review',
  });
  const reviewedPayload = build([document()], [reviewed]);
  assert.equal(reviewedPayload.p_document_events[0].action, 'retention_reviewed');
  assert.ok(reviewedPayload.p_candidate_documents[0].retention_review_at);
  const reopened = build([reviewed], [document({ retentionStatus: 'Review Required', retentionReason: 'Consent withdrawn' })]);
  assert.equal(reopened.p_document_events[0].action, 'retention_reopened');
});

test('flags legacy private files without a checksum for review instead of inventing one', () => {
  const payload = build(null, [document({ contentSha256: undefined })]);
  assert.equal(payload.p_candidate_documents[0].content_sha256, null);
  assert.equal(payload.p_candidate_documents[0].needs_review, true);
});

test('rejects malformed private file keys, hashes and file sizes', () => {
  assert.throws(() => build(null, [document({ privateFileKey: '../other-tenant' })]), /storage reference is invalid/i);
  assert.throws(() => build(null, [document({ contentSha256: 'not-a-hash' })]), /checksum is invalid/i);
  assert.throws(() => build(null, [document({ fileSize: 20 * 1024 * 1024 })]), /file size is invalid/i);
});

test('detects only candidate CV changes in mixed document lists', () => {
  assert.equal(hasCandidateDocumentChanges([{ id: 'agreement-1', type: 'Client Agreement' }], [
    { id: 'agreement-1', type: 'Client Agreement', title: 'Updated' },
  ]), false);
  assert.equal(hasCandidateDocumentChanges([], [document()]), true);
  assert.equal(hasCandidateDocumentChanges([document()], [document({ retentionStatus: 'Review Required' })]), true);
});

test('rejects missing tenant, actor, malformed snapshots and empty event sets', () => {
  assert.throws(() => build(null, [document()], { tenantId: '' }), /tenant ID/i);
  assert.throws(() => build(null, [document()], { actor: null }), /signed-in actor/i);
  assert.throws(() => build([], [document()], { at: 'not-a-date' }), /timestamp is invalid/i);
  assert.throws(() => build(null, [], { documents: [] }), /at least one candidate document event/i);
});


test('flags a candidate CV with no retention date for privacy review', () => {
  const noRetention = { ...candidate, retentionUntil: undefined };
  const payload = buildCandidateDocumentWorkflowPayload({
    tenantId,
    expectedDocuments: null,
    documents: [document()],
    candidates: [noRetention],
    actor,
    at,
    auditEvents: [],
    idFactory: () => 'b1c5e3d0-5b2a-4d4e-8f10-112233445566',
  });
  assert.equal(payload.p_candidate_documents[0].retention_until, null);
  assert.equal(payload.p_candidate_documents[0].needs_review, true);
});


test('marks pre-existing workspace CVs as legacy imports instead of attributing upload to the current editor', () => {
  const payload = build([document()], [document({ title: 'Updated CV title' })]);
  assert.equal(payload.p_candidate_documents[0].uploaded_by, 'legacy-import');
  assert.equal(payload.p_candidate_documents[0].upload_attribution_verified, false);
  assert.equal(payload.p_candidate_documents[0].needs_review, false);
  const newlyUploaded = build(null, [document()]);
  assert.equal(newlyUploaded.p_candidate_documents[0].uploaded_by, actor.id);
  assert.equal(newlyUploaded.p_candidate_documents[0].upload_attribution_verified, true);
});
