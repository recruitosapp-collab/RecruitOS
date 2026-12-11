import test from 'node:test';
import assert from 'node:assert/strict';
import { handleDocumentRoute } from './documentRoutes.js';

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

function harness({ actor = owner, users = [owner], docs = [], workspace = { candidates: [] }, auditEvents = [], now = () => Date.now() } = {}) {
  const data = { users, roles, documents: docs, workspace, 'audit-events': auditEvents };
  const writes = [];
  const fileCalls = { write: [], read: [], remove: [] };
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
  };
  const sessions = {
    async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; },
    async revoke() {},
  };
  const files = {
    async write(value) { fileCalls.write.push(value); return { privateFile: true, privateFileKey: '9d2aa51c-c29c-4602-8d2c-60a19c482218', fileSize: 5, mimeType: 'text/plain' }; },
    async read(id, mimeType) { fileCalls.read.push({ id, mimeType }); return 'data:text/plain;base64,aGVsbG8='; },
    async remove(id) { fileCalls.remove.push(id); },
  };
  return { data, writes, fileCalls, stores, sessions, files, now };
}

test('GET returns only role-visible documents and hydrates encrypted private files', async () => {
  const h = harness({ docs: [
    { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-key', mimeType: 'text/plain' },
    { id: 'agreement-1', title: 'Agreement', type: 'Client Agreement' },
  ] });
  const response = await handleDocumentRoute(request('/api/documents'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.documents.length, 2);
  assert.equal(body.documents[0].fileData, 'data:text/plain;base64,aGVsbG8=');
  assert.deepEqual(h.fileCalls.read, [{ id: 'private-key', mimeType: 'text/plain' }]);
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
  const doc = linkedCv({ privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id, retentionReviewAt: reviewAt });
  const auditEvent = { id: 'review-event', actorId: owner.id, action: 'candidate_cv_retention_reviewed', entityType: 'Document', entityId: 'cv-1', at: reviewAt };
  const h = harness({ docs: [doc], workspace: { candidates: [candidateRecord()] }, auditEvents: [auditEvent] });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents.length, 0);
  assert.deepEqual(h.fileCalls.remove, ['private-key']);
  const deletion = h.data['audit-events'].find((event) => event.action === 'deleted' && event.entityId === 'cv-1');
  assert.ok(deletion);
  assert.deepEqual(deletion.changedFields, [
    'type', 'relatedRecordType', 'relatedRecordId', 'candidateId', 'candidateIds',
    'retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason',
  ]);
  assert.equal(JSON.stringify(deletion).includes(reviewAt), false);
  assert.equal(JSON.stringify(deletion).includes('Candidate'), false);
});

test('rejects candidate CV deletion before retention date', async () => {
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id };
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
    privateFileKey: 'old-private-key',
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
  const existing = linkedCv({ privateFile: true, privateFileKey: 'private-key' });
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
      fileData: 'data:text/plain;base64,aGVsbG8=',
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
    privateFileKey: 'private-key',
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
    privateFileKey: 'private-key',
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
    privateFileKey: 'private-key',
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


test('batch consent-withdrawal review updates all linked CVs in one document write', async () => {
  const docs = [
    linkedCv({ id: 'cv-1', retentionStatus: 'Reviewed', retentionReviewBy: owner.id }),
    linkedCv({ id: 'cv-2', retentionStatus: 'Reviewed', retentionReviewBy: owner.id }),
    linkedCv({ id: 'cv-other', relatedRecordId: 'candidate-2', candidateId: 'candidate-2', candidateIds: ['candidate-2'] }),
  ]
  const h = harness({ docs, workspace: { candidates: [candidateRecord(), candidateRecord({ id: 'candidate-2', name: 'Second Candidate' })] } })
  const response = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1', 'cv-2'] }), h)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.documents.length, 2)
  assert.deepEqual(h.data.documents.map((document) => document.retentionStatus), ['Review Required', 'Review Required', undefined])
  assert.equal(h.writes.filter((write) => write.key === 'documents').length, 1)
  assert.equal(h.data['audit-events'].filter((event) => event.action === 'updated').length, 2)
  assert.ok(h.data.documents.slice(0, 2).every((document) => document.retentionReviewBy === null && document.retentionReason === 'Candidate consent withdrawn'))
})

test('batch consent-withdrawal review validates all IDs before any write', async () => {
  const h = harness({ docs: [linkedCv()] })
  const response = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1', 'missing'] }), h)
  assert.equal(response.status, 404)
  assert.equal(h.data.documents[0].retentionStatus, undefined)
  assert.equal(h.writes.filter((write) => write.key === 'documents').length, 0)
})

test('batch consent-withdrawal review rejects duplicate IDs and invalid clock values', async () => {
  const h = harness({ docs: [linkedCv()] })
  const duplicate = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1', 'cv-1'] }), h)
  assert.equal(duplicate.status, 400)
  assert.equal(h.writes.length, 0)
  const invalidClock = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1'] }), { ...h, now: () => Number.NaN })
  assert.equal(invalidClock.status, 503)
  assert.equal(h.writes.length, 0)
})


test('fails closed when the Worker clock is invalid before deleting a CV', async () => {
  const doc = linkedCv({ privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id, retentionReviewAt: new Date().toISOString() })
  const h = harness({ docs: [doc], workspace: { candidates: [candidateRecord()] }, auditEvents: [{
    id: 'review-event', actorId: owner.id, action: 'candidate_cv_retention_reviewed',
    entityType: 'Document', entityId: 'cv-1', at: doc.retentionReviewAt,
  }] })
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), { ...h, now: () => Number.NaN })
  assert.equal(response.status, 503)
  assert.equal(h.data.documents.length, 1)
  assert.deepEqual(h.fileCalls.remove, [])
})
