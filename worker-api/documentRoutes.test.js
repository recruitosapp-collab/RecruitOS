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

function harness({ actor = owner, users = [owner], docs = [], workspace = { candidates: [] } } = {}) {
  const data = { users, roles, documents: docs, workspace, 'audit-events': [] };
  const writes = [];
  const fileCalls = { write: [], read: [], remove: [] };
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
    async writeDocumentsAndAudit(expected, documents, events) {
      if (JSON.stringify(data.documents) !== JSON.stringify(expected)) return { saved: false, reason: 'conflict' };
      data.documents = documents;
      data['audit-events'] = [...data['audit-events'], ...events];
      writes.push({ key: 'documents+audit-events', value: { documents, events } });
      return { saved: true };
    },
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
  return { data, writes, fileCalls, stores, sessions, files };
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

test('POST encrypts file data and persists only private metadata plus audit event', async () => {
  const h = harness();
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'doc-1', title: 'Candidate CV', type: 'Candidate CV', fileData: 'data:text/plain;base64,aGVsbG8=' },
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
  const h = harness();
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'doc-1', title: 'Injected file', type: 'Candidate CV', privateFile: true, privateFileKey: 'other-tenant-object' },
  }), h);
  assert.equal(response.status, 400);
  assert.equal(h.data.documents.length, 0);
});

test('DELETE enforces candidate CV retention review before removing private file', async () => {
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', candidateId: 'candidate-1', privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewAt: '2026-11-26T10:00:00.000Z', retentionReviewBy: owner.id, retentionReason: 'Owner completed review' };
  const h = harness({ docs: [doc], workspace: { candidates: [{ id: 'candidate-1', name: 'Sensitive Candidate Name', retentionUntil: '2000-01-01' }] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents.length, 0);
  assert.deepEqual(h.fileCalls.remove, ['private-key']);
  const deletion = h.data['audit-events'].find((event) => event.action === 'deleted' && event.entityId === 'cv-1');
  assert.ok(deletion);
  assert.equal(deletion.actorId, owner.id);
  assert.deepEqual(deletion.changedFields, [
    'type', 'relatedRecordType', 'relatedRecordId', 'candidateId', 'candidateIds',
    'retentionStatus', 'retentionReviewAt', 'retentionReviewBy', 'retentionReason',
  ]);
  assert.equal(JSON.stringify(deletion).includes('2026-11-26T10:00:00.000Z'), false);
  assert.equal(JSON.stringify(deletion).includes('Sensitive Candidate Name'), false);
});

test('rejects malformed candidate retention dates before deleting a CV', async () => {
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', candidateId: 'candidate-1', privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id };
  const h = harness({ docs: [doc], workspace: { candidates: [{ id: 'candidate-1', name: 'Candidate', retentionUntil: '2000-99-99' }] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /valid candidate retention review date/i);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.fileCalls.remove.length, 0);
});

test('fails closed when the Worker clock is invalid before deleting a CV', async () => {
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', candidateId: 'candidate-1', privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id };
  const h = harness({ docs: [doc], workspace: { candidates: [{ id: 'candidate-1', name: 'Candidate', retentionUntil: '2000-01-01' }] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), { ...h, now: () => Number.NaN });
  assert.equal(response.status, 503);
  assert.equal(h.data.documents.length, 1);
  assert.deepEqual(h.fileCalls.remove, []);
});

test('rejects candidate CV deletion before retention date', async () => {
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id };
  const h = harness({ docs: [doc], workspace: { candidates: [{ id: 'candidate-1', name: 'Candidate', retentionUntil: '2099-01-01' }] } });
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

test('batch consent-withdrawal review updates all linked CVs in one write and audit', async () => {
  const docs = [
    { id: 'cv-1', title: 'Candidate CV 1', type: 'Candidate CV', candidateId: 'candidate-1', retentionStatus: 'Reviewed', retentionReviewBy: owner.id },
    { id: 'cv-2', title: 'Candidate CV 2', type: 'Candidate CV', candidateId: 'candidate-1', retentionStatus: 'Reviewed', retentionReviewBy: owner.id },
    { id: 'other', title: 'Other CV', type: 'Candidate CV', candidateId: 'candidate-2' },
  ];
  const h = harness({ docs });
  const response = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1', 'cv-2'] }), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.documents.length, 2);
  assert.deepEqual(h.data.documents.map((document) => document.retentionStatus), ['Review Required', 'Review Required', undefined]);
  assert.equal(h.writes.filter((write) => write.key === 'documents').length, 1);
  assert.equal(h.data['audit-events'].filter((event) => event.action === 'updated').length, 2);
  assert.ok(h.data.documents.slice(0, 2).every((document) => document.retentionReviewBy === null && document.retentionReason === 'Candidate consent withdrawn'));
});

test('batch consent-withdrawal review rejects the whole batch when any CV is missing', async () => {
  const h = harness({ docs: [
    { id: 'cv-1', title: 'Candidate CV 1', type: 'Candidate CV', candidateId: 'candidate-1' },
  ] });
  const response = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1', 'missing'] }), h);
  assert.equal(response.status, 404);
  assert.equal(h.data.documents[0].retentionStatus, undefined);
  assert.equal(h.writes.filter((write) => write.key === 'documents').length, 0);
});

test('batch consent-withdrawal review validates unique bounded IDs', async () => {
  const h = harness();
  const response = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1', 'cv-1'] }), h);
  assert.equal(response.status, 400);
  assert.equal(h.writes.length, 0);
});

test('consent-withdrawal CV review requires atomic document and audit persistence', async () => {
  const h = harness({ docs: [
    { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', candidateId: 'candidate-1' },
  ] });
  const before = structuredClone(h.data.documents);
  delete h.stores.writeDocumentsAndAudit;
  const response = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1'] }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.documents, before);
  assert.equal(h.data['audit-events'].length, 0);
});

test('consent-withdrawal CV review returns conflict without partial document or audit writes', async () => {
  const h = harness({ docs: [
    { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', candidateId: 'candidate-1' },
  ] });
  h.stores.writeDocumentsAndAudit = async () => ({ saved: false, reason: 'conflict' });
  const response = await handleDocumentRoute(request('/api/documents/retention/review-required', 'POST', { documentIds: ['cv-1'] }), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.documents[0].retentionStatus, undefined);
  assert.equal(h.data['audit-events'].length, 0);
});
