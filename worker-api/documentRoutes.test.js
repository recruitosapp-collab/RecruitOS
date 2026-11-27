import test from 'node:test';
import assert from 'node:assert/strict';
import { handleDocumentRoute } from './documentRoutes.js';
import { buildCandidateDocumentWorkflowPayload } from '../server/candidateDocumentPersistence.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Agreements', 'Vendors', 'Requirements', 'Candidates', 'Placements', 'Invoices'], canEdit: true, canManageTeam: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false },
];
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';

function request(path, method = 'GET', body, headers = {}) {
  return new Request(`https://recruitos.test${path}`, {
    method,
    headers: { Cookie: `recruitos_session=${token}`, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function harness({ actor = owner, users = [owner], docs = [], workspace = { candidates: [] }, auditEvents = [], now = () => Date.now(), candidateDocumentResult = { saved: true, duplicate: false } } = {}) {
  const data = { users, roles, documents: docs, workspace, 'audit-events': auditEvents };
  const writes = [];
  const fileCalls = { write: [], read: [], remove: [] };
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
    async recordCandidateDocuments(payload) {
      const rpcPayload = buildCandidateDocumentWorkflowPayload({
        tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
        ...payload,
        idFactory: () => 'b1c5e3d0-5b2a-4d4e-8f10-112233445566',
      });
      writes.push({ key: 'candidate-documents', value: rpcPayload });
      if (candidateDocumentResult?.saved) {
        data.documents = rpcPayload.p_documents;
        data['audit-events'] = [...(data['audit-events'] || []), ...(rpcPayload.p_audit_events || [])];
      }
      return candidateDocumentResult;
    },
  };
  const sessions = {
    async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; },
    async revoke() {},
  };
  const files = {
    async write(value) { fileCalls.write.push(value); return { privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218', fileSize: 5, mimeType: 'text/plain', contentSha256: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824' }; },
    async read(id, mimeType) { fileCalls.read.push({ id, mimeType }); return 'data:text/plain;base64,aGVsbG8='; },
    async remove(id) { fileCalls.remove.push(id); },
  };
  return { data, writes, fileCalls, stores, sessions, files, now };
}

test('GET returns only role-visible documents and hydrates encrypted private files', async () => {
  const h = harness({ docs: [
    { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218', mimeType: 'text/plain' },
    { id: 'agreement-1', title: 'Agreement', type: 'Client Agreement' },
  ] });
  const response = await handleDocumentRoute(request('/api/documents'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.documents.length, 2);
  assert.equal(body.documents[0].fileData, 'data:text/plain;base64,aGVsbG8=');
  assert.deepEqual(h.fileCalls.read, [{ id: '9d2aa51c-c29c-4602-8d2c-60a19c482218', mimeType: 'text/plain' }]);
});

test('GET filters documents by the authenticated user role', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter, users: [recruiter], docs: [
    { id: 'cv-1', title: 'CV', type: 'Candidate CV' },
    { id: 'agreement-1', title: 'Agreement', type: 'Client Agreement' },
  ] });
  const response = await handleDocumentRoute(request('/api/documents'), h);
  const body = await response.json();
  assert.deepEqual(body.documents.map((document) => document.id), ['cv-1']);
});

const candidateRecord = (overrides = {}) => ({ id: 'candidate-1', name: 'Candidate', retentionUntil: '2000-01-01', ...overrides });
const linkedCv = (overrides = {}) => ({
  id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV',
  relatedRecordType: 'Candidates', relatedRecordId: 'candidate-1',
  candidateId: 'candidate-1', candidateIds: ['candidate-1'],
  candidate: 'Candidate', relatedTo: 'Candidate', ...overrides,
});

test('POST encrypts file data and persists only private metadata plus audit event', async () => {
  const h = harness({ workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({ id: 'doc-1', fileData: 'data:text/plain;base64,aGVsbG8=' }),
  }), h);
  assert.equal(response.status, 200);
  assert.deepEqual(h.fileCalls.write, ['data:text/plain;base64,aGVsbG8=']);
  const stored = h.data.documents[0];
  assert.equal(stored.privateFile, true);
  assert.equal(stored.fileData, undefined);
  assert.equal(stored.privateFileKey, '9d2aa51c-c29c-4602-8d2c-60a19c482218');
  assert.equal(stored.contentSha256, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
  assert.equal(h.writes.some((write) => write.key === 'candidate-documents'), true);
  assert.equal(h.writes.find((write) => write.key === 'candidate-documents').value.p_candidate_documents[0].candidate_record_id, 'candidate-1');
  assert.equal(h.data['audit-events'][0].entityType, 'Document');
});

test('rejects a client-supplied private storage reference for a new document', async () => {
  const h = harness({ workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({ id: 'doc-1', title: 'Injected file', privateFile: true, privateFileKey: 'other-tenant-object' }),
  }), h);
  assert.equal(response.status, 400);
  assert.equal(h.data.documents.length, 0);
});

test('DELETE enforces candidate CV retention review before removing private file', async () => {
  const reviewAt = new Date().toISOString();
  const doc = linkedCv({ privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218', retentionStatus: 'Reviewed', retentionReviewBy: owner.id, retentionReviewAt: reviewAt });
  const auditEvent = { id: 'review-event', actorId: owner.id, action: 'candidate_cv_retention_reviewed', entityType: 'Document', entityId: 'cv-1', at: reviewAt };
  const h = harness({ docs: [doc], workspace: { candidates: [candidateRecord()] }, auditEvents: [auditEvent] });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents.length, 0);
  assert.deepEqual(h.fileCalls.remove, ['9d2aa51c-c29c-4602-8d2c-60a19c482218']);
});

test('rejects candidate CV deletion before retention date', async () => {
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218', retentionStatus: 'Reviewed', retentionReviewBy: owner.id };
  const h = harness({ docs: [doc], workspace: { candidates: [{ id: 'candidate-1', name: 'Candidate', retentionUntil: '2099-01-01' }] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.fileCalls.remove.length, 0);
});

test('POST rejects a new CV that is linked only by candidate name', async () => {
  const h = harness({ workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'cv-name-only', title: 'Candidate CV', type: 'Candidate CV', candidate: 'Candidate', relatedTo: 'Candidate', fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.fileCalls.write.length, 0);
  assert.equal(h.data.documents.length, 0);
});

test('POST rejects a candidate ID that is not present exactly once in the tenant workspace', async () => {
  const h = harness({ workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({ id: 'cv-unknown', relatedRecordId: 'candidate-other', candidateId: 'candidate-other', candidateIds: ['candidate-other'], fileData: 'data:text/plain;base64,aGVsbG8=' }),
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.fileCalls.write.length, 0);
});

test('POST cannot forge owner CV retention-review metadata on a new document', async () => {
  const h = harness({ workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({
      id: 'cv-forged-review',
      fileData: 'data:text/plain;base64,aGVsbG8=',
      retentionStatus: 'Reviewed',
      retentionReviewAt: '2099-01-01T00:00:00.000Z',
      retentionReviewBy: owner.id,
      retentionReason: 'Client supplied approval',
    }),
  }), h);
  assert.equal(response.status, 400);
  assert.equal(h.fileCalls.write.length, 0);
  assert.equal(h.data.documents.length, 0);
});

test('POST preserves server-owned retention metadata when an inline editor omits those fields', async () => {
  const existing = linkedCv({
    privateFile: true,
    privateFileKey: '8d2aa51c-c29c-4602-8d2c-60a19c482218',
    retentionStatus: 'Review Required',
    retentionReviewAt: '2026-11-25T10:00:00.000Z',
    retentionReviewBy: null,
    retentionReason: 'Candidate consent withdrawn',
  });
  const h = harness({ docs: [existing], workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({ id: 'cv-1', fileData: 'data:text/plain;base64,aGVsbG8=' }),
  }), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents[0].retentionStatus, 'Review Required');
  assert.equal(h.data.documents[0].retentionReviewAt, '2026-11-25T10:00:00.000Z');
  assert.equal(h.data.documents[0].retentionReviewBy, null);
  assert.equal(h.data.documents[0].retentionReason, 'Candidate consent withdrawn');
});

test('POST cannot reassign an existing candidate CV to another candidate', async () => {
  const existing = linkedCv({ privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218' });
  const h = harness({
    docs: [existing],
    workspace: { candidates: [candidateRecord(), candidateRecord({ id: 'candidate-2', name: 'Second Candidate' })] },
  });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({
      ...existing,
      relatedRecordId: 'candidate-2',
      candidateId: 'candidate-2',
      candidateIds: ['candidate-2'],
      candidate: 'Second Candidate',
      relatedTo: 'Second Candidate',
      fileData: 'data:text/plain;base64,aGVsbG8=',
    }),
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.fileCalls.write.length, 0);
});

test('PUT cannot forge or rewrite owner-only retention review metadata', async () => {
  const existing = linkedCv({
    retentionStatus: 'Review Required',
    retentionReviewAt: '2026-11-25T10:00:00.000Z',
    retentionReviewBy: null,
    retentionReason: 'Candidate consent withdrawn',
  });
  const h = harness({ docs: [existing], workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [{
      ...existing,
      retentionStatus: 'Reviewed',
      retentionReviewAt: '2099-01-01T00:00:00.000Z',
      retentionReviewBy: owner.id,
      retentionReason: 'Forged owner review',
    }],
  }), h);
  assert.equal(response.status, 400);
  assert.equal(h.data.documents[0].retentionStatus, 'Review Required');
  assert.equal(h.data.documents[0].retentionReviewBy, null);
  assert.equal(h.fileCalls.write.length, 0);
});

test('PATCH stamps an owner review with server time and actor attribution', async () => {
  const instant = Date.now();
  const h = harness({
    docs: [linkedCv({ retentionStatus: 'Review Required' })],
    workspace: { candidates: [candidateRecord()] },
    now: () => instant,
  });
  const response = await handleDocumentRoute(request('/api/documents/cv-1/retention', 'PATCH', { status: 'Reviewed' }), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.document.retentionReviewAt, new Date(instant).toISOString());
  assert.equal(body.document.retentionReviewBy, owner.id);
  assert.equal(h.data['audit-events'].at(-1).actorId, owner.id);
  assert.equal(h.data['audit-events'].at(-1).action, 'candidate_cv_retention_reviewed');
  assert.equal(h.data['audit-events'].at(-1).at, new Date(instant).toISOString());
  assert.equal(h.data['audit-events'].at(-1).changedFields.includes('retentionReviewAt'), true);
});

test('PATCH refuses to review an unlinked candidate CV', async () => {
  const h = harness({
    docs: [{ id: 'cv-orphan', title: 'Orphan CV', type: 'Candidate CV', candidate: 'Missing person' }],
    workspace: { candidates: [candidateRecord()] },
  });
  const response = await handleDocumentRoute(request('/api/documents/cv-orphan/retention', 'PATCH', { status: 'Reviewed' }), h);
  assert.equal(response.status, 409);
  assert.equal(h.writes.length, 0);
});

test('DELETE rejects malformed candidate retention dates', async () => {
  const doc = linkedCv({
    privateFile: true,
    privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    retentionStatus: 'Reviewed',
    retentionReviewBy: owner.id,
    retentionReviewAt: new Date().toISOString(),
  });
  const h = harness({ docs: [doc], workspace: { candidates: [candidateRecord({ retentionUntil: '2026-02-30' })] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.fileCalls.remove.length, 0);
});

test('DELETE rejects forged-looking review metadata without a matching append-only review event', async () => {
  const reviewAt = new Date().toISOString();
  const doc = linkedCv({
    privateFile: true,
    privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    retentionStatus: 'Reviewed',
    retentionReviewBy: owner.id,
    retentionReviewAt: reviewAt,
  });
  const h = harness({ docs: [doc], workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.fileCalls.remove.length, 0);
});

test('DELETE rejects a candidate CV review without a valid server timestamp', async () => {
  const doc = linkedCv({
    privateFile: true,
    privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    retentionStatus: 'Reviewed',
    retentionReviewBy: owner.id,
    retentionReviewAt: 'not-a-timestamp',
  });
  const h = harness({ docs: [doc], workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.fileCalls.remove.length, 0);
});

test('falls back to legacy API until tenant users have been migrated', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  assert.equal(await handleDocumentRoute(request('/api/documents'), h), null);
});

test('rejects cross-origin document API requests', async () => {
  const h = harness();
  const response = await handleDocumentRoute(request('/api/documents', 'GET', undefined, { Origin: 'https://attacker.example' }), h);
  assert.equal(response.status, 403);
});


test('candidate CV write fails closed and cleans a newly uploaded file when relational RPC is missing', async () => {
  const h = harness({ workspace: { candidates: [candidateRecord()] } });
  delete h.stores.recordCandidateDocuments;
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({ id: 'doc-missing-rpc', fileData: 'data:text/plain;base64,aGVsbG8=' }),
  }), h);
  assert.equal(response.status, 503);
  assert.equal(h.data.documents.length, 0);
  assert.deepEqual(h.fileCalls.remove, ['9d2aa51c-c29c-4602-8d2c-60a19c482218']);
});

test('candidate CV write returns 409 and compensates storage on a stale document snapshot', async () => {
  const h = harness({
    workspace: { candidates: [candidateRecord()] },
    candidateDocumentResult: { saved: false, reason: 'conflict' },
  });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: linkedCv({ id: 'doc-conflict', fileData: 'data:text/plain;base64,aGVsbG8=' }),
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.documents.length, 0);
  assert.deepEqual(h.fileCalls.remove, ['9d2aa51c-c29c-4602-8d2c-60a19c482218']);
});

test('candidate CV replacement under an existing document ID is rejected before file upload', async () => {
  const existing = linkedCv({ privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218' });
  const h = harness({ docs: [existing], workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { ...existing, fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.fileCalls.write.length, 0);
  assert.equal(h.data.documents.length, 1);
});

test('candidate CV deletion writes a tombstone event before private object cleanup', async () => {
  const reviewAt = new Date().toISOString();
  const doc = linkedCv({
    privateFile: true,
    privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    contentSha256: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    retentionStatus: 'Reviewed',
    retentionReviewBy: owner.id,
    retentionReviewAt: reviewAt,
  });
  const auditEvent = { id: 'review-event', actorId: owner.id, action: 'candidate_cv_retention_reviewed', entityType: 'Document', entityId: 'cv-1', at: reviewAt };
  const h = harness({ docs: [doc], workspace: { candidates: [candidateRecord()] }, auditEvents: [auditEvent] });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 200);
  const payload = h.writes.find((write) => write.key === 'candidate-documents').value;
  assert.equal(payload.p_candidate_documents[0].deleted_by, owner.id);
  assert.equal(payload.p_document_events[0].action, 'deleted');
  assert.deepEqual(h.fileCalls.remove, ['9d2aa51c-c29c-4602-8d2c-60a19c482218']);
});


test('document type cannot be changed under an existing candidate CV ID', async () => {
  const existing = linkedCv({ privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218' });
  const h = harness({ docs: [existing], workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { ...existing, type: 'Invoice' },
  }), h);
  assert.equal(response.status, 409);
  assert.equal(h.fileCalls.write.length, 0);
  assert.equal(h.data.documents[0].type, 'Candidate CV');
});


test('candidate CV checksum, size and MIME type cannot be forged through metadata updates', async () => {
  const checksum = 'a'.repeat(64);
  const existing = linkedCv({
    privateFile: true,
    privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
    contentSha256: checksum,
    fileSize: 1024,
    mimeType: 'application/pdf',
  });
  const h = harness({ docs: [existing], workspace: { candidates: [candidateRecord()] } });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { ...existing, contentSha256: 'b'.repeat(64), fileSize: 1, mimeType: 'text/plain' },
  }), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents[0].contentSha256, checksum);
  assert.equal(h.data.documents[0].fileSize, 1024);
  assert.equal(h.data.documents[0].mimeType, 'application/pdf');
});
