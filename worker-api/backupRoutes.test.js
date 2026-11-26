import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBackupRoute } from './backupRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', email: 'owner@example.com', roleId: 'owner', isOwner: true, active: true, passwordHash: 'secret-hash', passwordSalt: 'secret-salt' };
const modules = ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings'];
const roles = [{ id: 'owner', name: 'Agency Owner', modules, canEdit: true, canManageTeam: true }];
const workspace = {
  clients: [], requirements: [], candidates: [], interviews: [],
  workspaceData: { Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [] },
};
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';

function request(method = 'GET', body, headers = {}) {
  return new Request('https://recruitos.test/api/backup' + (method === 'POST' ? '/restore' : ''), {
    method,
    headers: { Cookie: 'recruitos_session=' + token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function harness({ actor = owner, users = [owner], initial = {}, failWrite = null, failLedgerImport = false } = {}) {
  const data = { users, workspace, documents: [], roles, settings: {}, 'audit-events': [], ...initial };
  const imported = [];
  const removed = [];
  const writtenFiles = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) {
      if (failWrite === key) throw new Error('write failed');
      data[key] = value;
    },
    async deleteStore(key) { delete data[key]; },
    async readAiCreditLedger() { return []; },
    async importAiCreditLedger(entries) {
      if (failLedgerImport) throw new Error('atomic ledger import failed');
      imported.push(...entries);
    },
  };
  const sessions = { async get() { return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  const files = {
    async read(id) { return 'data:application/pdf;base64,QQ=='; },
    async write(dataUrl) { const privateFileKey = 'new-file-' + writtenFiles.length; writtenFiles.push(privateFileKey); return { privateFile: true, privateFileKey, fileSize: 1, mimeType: 'application/pdf' }; },
    async remove(id) { removed.push(id); },
  };
  return { data, stores, sessions, files, imported, removed, writtenFiles };
}

function validBackup(overrides = {}) {
  return {
    schemaVersion: 'recruitos-backup-v1',
    exportedAt: '2026-11-25T00:00:00.000Z',
    workspace: structuredClone(workspace),
    documents: [],
    roles: structuredClone(roles),
    settings: { legalName: 'Restored Agency' },
    aiCreditLedger: [{ id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577', type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', idempotencyKey: 'usage-1', createdAt: '2026-11-01T00:00:00.000Z' }],
    ...overrides,
  };
}

test('owner can export tenant backup without exposing password credentials', async () => {
  const h = harness();
  const response = await handleBackupRoute(request(), h);
  assert.equal(response.status, 200);
  const { backup } = await response.json();
  assert.equal(backup.schemaVersion, 'recruitos-backup-v1');
  assert.equal(backup.userDirectory[0].email, 'owner@example.com');
  assert.equal('passwordHash' in backup.userDirectory[0], false);
  assert.equal('passwordSalt' in backup.userDirectory[0], false);
  assert.equal(h.data['audit-events'][0].action, 'exported');
});

test('backup route falls back before user migration and rejects cross-origin requests', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  assert.equal(await handleBackupRoute(request(), h), null);
  const blocked = await handleBackupRoute(request('GET', undefined, { Origin: 'https://attacker.example' }), harness());
  assert.equal(blocked.status, 403);
});

test('only the active workspace owner can export or restore', async () => {
  const recruiter = { ...owner, isOwner: false, roleId: 'recruiter' };
  const denied = await handleBackupRoute(request(), harness({ actor: recruiter, users: [recruiter] }));
  assert.equal(denied.status, 403);
});

test('restore validates schema and does not mutate data for invalid backup', async () => {
  const h = harness();
  const response = await handleBackupRoute(request('POST', { backup: { schemaVersion: 'wrong' } }), h);
  assert.equal(response.status, 400);
  assert.deepEqual(h.data.workspace, workspace);
  assert.equal(h.imported.length, 0);
});

test('owner restore replaces workspace stores, imports ledger and preserves account credentials', async () => {
  const h = harness({ initial: { workspace: { ...structuredClone(workspace), clients: [{ id: 'old' }] }, documents: [{ id: 'old-doc', title: 'Old', type: 'Job Description' }] } });
  const backup = validBackup({
    workspace: { ...structuredClone(workspace), clients: [{ id: 'new', name: 'Restored client' }] },
    documents: [{ id: 'doc-1', title: 'New CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' }],
  });
  const response = await handleBackupRoute(request('POST', { backup }), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.workspace.clients[0].id, 'new');
  assert.equal(h.data.documents[0].privateFile, true);
  assert.equal(h.data.users[0].passwordHash, 'secret-hash');
  assert.equal(h.imported.length, 1);
  assert.deepEqual(h.removed, ['old-doc']);
  assert.equal(h.data['audit-events'].at(-1).action, 'restored');
});

test('restore rolls back persisted stores and removes staged files after a write failure', async () => {
  const h = harness({ failWrite: 'settings' });
  const response = await handleBackupRoute(request('POST', { backup: validBackup({
    documents: [{ id: 'doc-1', title: 'New CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' }],
  }) }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.workspace, workspace);
  assert.deepEqual(h.data.documents, []);
  assert.deepEqual(h.removed, ['new-file-0']);
});

test('restore rolls back workspace stores and staged files when atomic ledger import fails', async () => {
  const h = harness({ failLedgerImport: true });
  const response = await handleBackupRoute(request('POST', { backup: validBackup({
    workspace: { ...structuredClone(workspace), clients: [{ id: 'restored-client' }] },
    documents: [{ id: 'restored-doc', title: 'Restored CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' }],
  }) }), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.workspace, workspace);
  assert.deepEqual(h.data.documents, []);
  assert.deepEqual(h.data.roles, roles);
  assert.deepEqual(h.data.settings, {});
  assert.deepEqual(h.imported, []);
  assert.deepEqual(h.removed, ['new-file-0']);
});

test('backup export initializes the default role catalogue when migrating an older workspace', async () => {
  const h = harness({ initial: { roles: null } });
  const response = await handleBackupRoute(request(), h);
  assert.equal(response.status, 200);
  const { backup } = await response.json();
  assert.equal(backup.roles[0].id, 'owner');
  assert.equal(backup.roles.length, 9);
  assert.equal(h.data.roles, null);
});

test('restore rejects null and array JSON bodies with a client error', async () => {
  const h = harness();
  const nullBody = await handleBackupRoute(new Request('https://recruitos.test/api/backup/restore', {
    method: 'POST', headers: { Cookie: 'recruitos_session=' + token, 'Content-Type': 'application/json' }, body: 'null',
  }), h);
  const arrayBody = await handleBackupRoute(new Request('https://recruitos.test/api/backup/restore', {
    method: 'POST', headers: { Cookie: 'recruitos_session=' + token, 'Content-Type': 'application/json' }, body: '[]',
  }), h);
  assert.equal(nullBody.status, 400);
  assert.equal(arrayBody.status, 400);
});
