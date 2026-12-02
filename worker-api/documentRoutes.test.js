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

function harness({ actor = owner, users = [owner], docs = [], workspace = { candidates: [] }, initialRoles = roles, failStoreWriteKey = null, failAfterStoreWriteKey = null, partialStoreWriteKey = null } = {}) {
  const data = { users, roles: initialRoles, documents: docs, workspace, 'audit-events': [] };
  const writes = [];
  const fileCalls = { write: [], read: [], remove: [] };
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) {
      if (key === failStoreWriteKey) throw new Error('injected store write failure');
      if (key === partialStoreWriteKey) {
        const partial = Array.isArray(value) ? value.map((document) => {
          const next = { ...document };
          delete next.candidateId;
          return next;
        }) : value;
        data[key] = partial;
        writes.push({ key, value: partial });
        throw new Error('injected partial store commit');
      }
      data[key] = value;
      writes.push({ key, value });
      if (key === failAfterStoreWriteKey) throw new Error('injected lost response after store commit');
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

test('POST rejects malformed document records before private-file or metadata writes', async () => {
  const original = { id: 'existing-agreement', title: 'Existing Agreement', type: 'Client Agreement' };
  const invalidDocuments = [
    { id: '', title: 'Missing ID', type: 'Client Agreement' },
    { id: 'doc-blank-title', title: '   ', type: 'Client Agreement' },
    { id: 'doc-unknown-type', title: 'Unknown type', type: 'Unregistered Document' },
    { id: 'doc-bad-file-data', title: 'Malformed file data', type: 'Client Agreement', fileData: { unexpected: true } },
  ];
  for (const document of invalidDocuments) {
    const h = harness({ docs: [original] });
    const response = await handleDocumentRoute(request('/api/documents', 'POST', { document }), h);
    assert.equal(response.status, 400);
    assert.deepEqual(h.data.documents, [original]);
    assert.deepEqual(h.fileCalls.write, []);
    assert.deepEqual(h.fileCalls.remove, []);
    assert.deepEqual(h.writes, []);
  }
});

test('POST removes a newly uploaded private file when document metadata persistence fails', async () => {
  const h = harness({ failStoreWriteKey: 'documents' });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'doc-failed', title: 'Candidate CV', type: 'Candidate CV', fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 503);
  assert.equal(h.data.documents.length, 0);
  assert.deepEqual(h.fileCalls.remove, ['9d2aa51c-c29c-4602-8d2c-60a19c482218']);
  assert.deepEqual(h.writes, []);
});

test('POST retains the private file and reports unknown when linkage metadata is only partially persisted', async () => {
  const h = harness({ partialStoreWriteKey: 'documents' });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: {
      id: 'doc-partial', title: 'Candidate CV', type: 'Candidate CV', fileData: 'data:text/plain;base64,aGVsbG8=',
      relatedRecordType: 'Candidates', relatedRecordId: 'candidate-1', candidateId: 'candidate-1', candidateIds: ['candidate-1'],
    },
  }), h);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, 'DOCUMENT_PERSISTENCE_UNKNOWN');
  assert.match(body.error, /outcome is unknown/);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.data.documents[0].candidateId, undefined);
  assert.equal(h.data.documents[0].privateFile, true);
  assert.equal(h.data.documents[0].privateFileKey, '9d2aa51c-c29c-4602-8d2c-60a19c482218');
  assert.deepEqual(h.fileCalls.remove, []);
});

test('POST confirms a committed document when the store response is lost after persistence', async () => {
  const h = harness({ failAfterStoreWriteKey: 'documents' });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'doc-committed', title: 'Candidate CV', type: 'Candidate CV', fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.data.documents[0].privateFile, true);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.equal(h.data['audit-events'].length, 1);
});

test('PUT removes uploaded files when initial legacy document migration cannot persist metadata', async () => {
  const h = harness({ failStoreWriteKey: 'documents' });
  h.data.documents = null;
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [{ id: 'legacy-doc', title: 'Legacy CV', type: 'Candidate CV', fileData: 'data:text/plain;base64,aGVsbG8=' }],
  }), h);
  assert.equal(response.status, 503);
  assert.equal(h.data.documents, null);
  assert.deepEqual(h.fileCalls.remove, ['9d2aa51c-c29c-4602-8d2c-60a19c482218']);
  assert.deepEqual(h.writes, []);
});

test('PUT waits for all parallel uploads and cleans successful objects when another upload fails', async () => {
  const h = harness();
  h.data.documents = null;
  let writeCount = 0;
  h.files.write = async (value) => {
    h.fileCalls.write.push(value);
    writeCount += 1;
    if (writeCount === 2) throw new Error('injected storage upload failure');
    return { privateFile: true, privateFileKey: 'private-upload-one', fileSize: 5, mimeType: 'text/plain' };
  };
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [
      { id: 'legacy-one', title: 'Legacy CV One', type: 'Candidate CV', fileData: 'data:text/plain;base64,one=' },
      { id: 'legacy-two', title: 'Legacy CV Two', type: 'Candidate CV', fileData: 'data:text/plain;base64,two=' },
    ],
  }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.fileCalls.remove, ['private-upload-one']);
  assert.equal(h.data.documents, null);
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
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', candidateId: 'candidate-1', privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id };
  const h = harness({ docs: [doc], workspace: { candidates: [{ id: 'candidate-1', name: 'Candidate', retentionUntil: '2000-01-01' }] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents.length, 0);
  assert.deepEqual(h.fileCalls.remove, ['private-key']);
});

test('rejects candidate CV deletion before retention date', async () => {
  const doc = { id: 'cv-1', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-key', retentionStatus: 'Reviewed', retentionReviewBy: owner.id };
  const h = harness({ docs: [doc], workspace: { candidates: [{ id: 'candidate-1', name: 'Candidate', retentionUntil: '2099-01-01' }] } });
  const response = await handleDocumentRoute(request('/api/documents/cv-1', 'DELETE'), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.fileCalls.remove.length, 0);
});

test('fails closed when tenant users have not been migrated', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  const response = await handleDocumentRoute(request('/api/documents'), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'WORKER_AUTH_STORE_UNAVAILABLE');
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
});

test('rejects cross-origin document API requests', async () => {
  const h = harness();
  const response = await handleDocumentRoute(request('/api/documents', 'GET', undefined, { Origin: 'https://attacker.example' }), h);
  assert.equal(response.status, 403);
});


test('string false owner and edit flags cannot grant document mutation access', async () => {
  const legacyRecruiter = { ...owner, roleId: 'recruiter', isOwner: 'false' };
  const legacyRoles = roles.map((role) => role.id === 'recruiter'
    ? { ...role, modules: ['Candidates', 'Documents'], canEdit: 'false', canManageTeam: 'false' }
    : role);
  const h = harness({ actor: legacyRecruiter, users: [legacyRecruiter], initialRoles: legacyRoles });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'legacy-doc', title: 'Candidate CV', type: 'Candidate CV', fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 403);
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.writes, []);
});


test('POST audits replacement of a same-size private document file', async () => {
  const h = harness({ docs: [{
    id: 'doc-replace', title: 'Agreement', type: 'Client Agreement',
    privateFile: true, privateFileKey: 'old-private-key', fileSize: 5, mimeType: 'text/plain',
  }] });
  h.files.write = async (value) => {
    h.fileCalls.write.push(value);
    return { privateFile: true, privateFileKey: 'new-private-key', fileSize: 5, mimeType: 'text/plain' };
  };
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'doc-replace', title: 'Agreement', type: 'Client Agreement', fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.documents[0].privateFileKey, 'new-private-key');
  assert.deepEqual(h.fileCalls.remove, ['old-private-key']);
  assert.equal(h.data['audit-events'].length, 1);
  assert.ok(h.data['audit-events'][0].changedFields.includes('file'));
});


test('POST requires write access to the existing document type before reclassification', async () => {
  const agreementEditor = { ...owner, roleId: 'agreement-editor', isOwner: false };
  const initialRoles = [...roles, { id: 'agreement-editor', name: 'Agreement Editor', modules: ['Agreements'], canEdit: true, canManageTeam: false }];
  const original = { id: 'cv-protected', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-cv' };
  const h = harness({ actor: agreementEditor, users: [agreementEditor], initialRoles, docs: [original] });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'cv-protected', title: 'Agreement', type: 'Client Agreement', fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 403);
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
  assert.equal(h.data.documents[0].type, 'Candidate CV');
});

test('POST cannot reclassify a Candidate CV to bypass retention-reviewed deletion', async () => {
  const original = { id: 'cv-reclassify', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-cv' };
  const h = harness({ docs: [original] });
  const response = await handleDocumentRoute(request('/api/documents', 'POST', {
    document: { id: 'cv-reclassify', title: 'Agreement', type: 'Client Agreement', fileData: 'data:text/plain;base64,aGVsbG8=' },
  }), h);
  assert.equal(response.status, 409);
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
  assert.equal(h.data.documents[0].type, 'Candidate CV');
});

test('PUT preserves omitted Candidate CVs so deletion must use the retention-reviewed route', async () => {
  const original = { id: 'cv-retained', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-cv' };
  const h = harness({ docs: [original] });
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', { documents: [] }), h);
  assert.equal(response.status, 200);
  assert.deepEqual(h.data.documents, [original]);
  assert.deepEqual(h.fileCalls.remove, []);
});

test('PUT rejects a non-owner attempt to replace an existing Candidate CV', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const original = { id: 'cv-owner-only', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-cv' };
  const h = harness({ actor: recruiter, users: [recruiter], docs: [original] });
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [{ ...original, fileData: 'data:text/plain;base64,aGVsbG8=' }],
  }), h);
  assert.equal(response.status, 403);
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
  assert.equal(h.data.documents[0].privateFileKey, 'private-cv');
});

test('PUT cannot reclassify a Candidate CV even for the workspace owner', async () => {
  const original = { id: 'cv-put-reclassify', title: 'Candidate CV', type: 'Candidate CV', privateFile: true, privateFileKey: 'private-cv' };
  const h = harness({ docs: [original] });
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [{ ...original, type: 'Client Agreement' }],
  }), h);
  assert.equal(response.status, 409);
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
  assert.equal(h.data.documents[0].type, 'Candidate CV');
});


test('PUT rejects moving an inaccessible existing document into an editable module', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const original = { id: 'agreement-to-candidate', title: 'Agreement', type: 'Client Agreement' };
  const h = harness({ actor: recruiter, users: [recruiter], docs: [original] });
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [{ ...original, title: 'Candidate CV', type: 'Candidate CV' }],
  }), h);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'This role cannot change a document across module permissions.');
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.data.documents, [original]);
});

test('PUT rejects moving an editable existing document into an inaccessible module instead of dropping it', async () => {
  const agreementEditor = { ...owner, roleId: 'agreement-editor', isOwner: false };
  const initialRoles = [...roles, { id: 'agreement-editor', name: 'Agreement Editor', modules: ['Agreements'], canEdit: true, canManageTeam: false }];
  const original = { id: 'agreement-to-candidate', title: 'Agreement', type: 'Client Agreement' };
  const h = harness({ actor: agreementEditor, users: [agreementEditor], initialRoles, docs: [original] });
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [{ ...original, title: 'Candidate CV', type: 'Candidate CV' }],
  }), h);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'This role cannot change a document across module permissions.');
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.data.documents, [original]);
});
test('PUT rejects duplicate document IDs before private uploads or metadata writes', async () => {
  const h = harness({ docs: [{ id: 'existing-agreement', title: 'Existing', type: 'Client Agreement' }] });
  const duplicate = { id: 'new-agreement', title: 'New agreement', type: 'Client Agreement', fileData: 'data:text/plain;base64,aGVsbG8=' };
  const response = await handleDocumentRoute(request('/api/documents', 'PUT', {
    documents: [duplicate, { ...duplicate, title: 'Conflicting duplicate' }],
  }), h);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, 'Document list contains duplicate IDs.');
  assert.deepEqual(h.fileCalls.write, []);
  assert.deepEqual(h.fileCalls.remove, []);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.data.documents, [{ id: 'existing-agreement', title: 'Existing', type: 'Client Agreement' }]);
});


test('PUT rejects malformed document list entries before deleting existing documents or touching files', async () => {
  const original = {
    id: 'agreement-1', title: 'Existing Agreement', type: 'Client Agreement',
    privateFile: true, privateFileKey: 'agreement-private-key',
  };
  const invalidLists = [
    [null],
    [{}],
    [{ id: '', title: 'Missing ID', type: 'Client Agreement' }],
    [{ id: 'agreement-1', title: '   ', type: 'Client Agreement' }],
    [{ id: 'agreement-1', title: 'Unknown type', type: 'Unregistered Document' }],
    [{ id: 'agreement-1', title: 'Malformed file data', type: 'Client Agreement', fileData: { unexpected: true } }],
  ];
  for (const documents of invalidLists) {
    const h = harness({ docs: [original] });
    const response = await handleDocumentRoute(request('/api/documents', 'PUT', { documents }), h);
    assert.equal(response.status, 400);
    assert.deepEqual(h.data.documents, [original]);
    assert.deepEqual(h.fileCalls.write, []);
    assert.deepEqual(h.fileCalls.remove, []);
    assert.deepEqual(h.writes, []);
  }
});

