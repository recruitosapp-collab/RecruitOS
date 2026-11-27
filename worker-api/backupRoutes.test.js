import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { handleBackupRoute } from './backupRoutes.js';
import { createBackupIntegrityService } from './backupIntegrity.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', email: 'owner@example.com', roleId: 'owner', isOwner: true, active: true, passwordHash: 'secret-hash', passwordSalt: 'secret-salt' };
const modules = ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings'];
const roles = [{ id: 'owner', name: 'Agency Owner', modules, canEdit: true, canManageTeam: true }];
const workspace = {
  clients: [], requirements: [], candidates: [], interviews: [],
  workspaceData: { Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [] },
};
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
const TENANT_A = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const TENANT_B = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
const backupIntegrity = createBackupIntegrityService({ signingKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', cryptoImpl: webcrypto });

function request(method = 'GET', body, headers = {}) {
  return new Request('https://recruitos.test/api/backup' + (method === 'POST' ? '/restore' : ''), {
    method,
    headers: { Cookie: 'recruitos_session=' + token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function harness({
  actor = owner,
  users = [owner],
  initial = {},
  failWrite = null,
  failRollbackWrite = null,
  failFileWriteAt = null,
  invalidFileKeyAt = null,
  slowFileWriteAt = null,
  fileWriteDelayMs = 0,
  failRemove = null,
  tenantId = TENANT_A,
} = {}) {
  const data = { users, workspace, documents: [], roles, settings: {}, 'audit-events': [], ...initial };
  const imported = [];
  const removed = [];
  const writtenFiles = [];
  const fileWriteAttempts = { value: 0 };
  const readCalls = [];
  const writes = [];
  const writeAttempts = new Map();
  const stores = {
    async readStore(key) { readCalls.push(key); return data[key] ?? null; },
    async writeStore(key, value) {
      writes.push(key);
      const attempt = (writeAttempts.get(key) || 0) + 1;
      writeAttempts.set(key, attempt);
      if ((failWrite === key && attempt === 1) || (failRollbackWrite === key && attempt > 1)) {
        throw new Error('write failed');
      }
      data[key] = value;
    },
    async deleteStore(key) { delete data[key]; },
    async readAiCreditLedger() { return []; },
    async importAiCreditLedger(entries) {
      imported.push(...entries);
      return { imported: entries.length, skipped: 0 };
    },
  };
  const sessions = { async get() { return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  const files = {
    async read(id) { return 'data:application/pdf;base64,QQ=='; },
    async write(dataUrl) {
      const index = fileWriteAttempts.value++;
      if (slowFileWriteAt === index) {
        await new Promise((resolve) => setTimeout(resolve, fileWriteDelayMs));
      }
      if (failFileWriteAt === index) throw new Error('file staging failed');
      const privateFileKey = invalidFileKeyAt === index
        ? 'invalid-file-' + index
        : `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
      writtenFiles.push(privateFileKey);
      return { privateFile: true, privateFileKey, fileSize: 1, mimeType: 'application/pdf' };
    },
    async remove(id) {
      if (failRemove === id) throw new Error('file cleanup failed');
      removed.push(id);
    },
  };
  return { data, stores, sessions, files, imported, removed, writtenFiles, fileWriteAttempts, readCalls, writes, tenantId, backupIntegrity };
}

function validBackup(overrides = {}) {
  return {
    schemaVersion: 'recruitos-backup-v2',
    tenantId: TENANT_A,
    exportedAt: '2026-11-25T00:00:00.000Z',
    workspace: structuredClone(workspace),
    documents: [],
    roles: structuredClone(roles),
    settings: { legalName: 'Restored Agency' },
    aiCreditLedger: [{ id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445577', type: 'usage', bucket: 'included', creditsDelta: -1, month: '2026-11', idempotencyKey: 'usage-1', createdAt: '2026-11-01T00:00:00.000Z' }],
    ...overrides,
  };
}

async function signedBackup(overrides = {}) {
  const backup = validBackup(overrides);
  backup.integrity = await backupIntegrity.sign(backup);
  return backup;
}

test('owner can export tenant backup without exposing password credentials', async () => {
  const h = harness();
  const response = await handleBackupRoute(request(), h);
  assert.equal(response.status, 200);
  const { backup } = await response.json();
  assert.equal(backup.schemaVersion, 'recruitos-backup-v2');
  assert.equal(backup.tenantId, TENANT_A);
  const { integrity, ...unsignedBackup } = backup;
  assert.equal(await backupIntegrity.verify(unsignedBackup, integrity), true);
  assert.equal(backup.userDirectory[0].email, 'owner@example.com');
  assert.equal('passwordHash' in backup.userDirectory[0], false);
  assert.equal('passwordSalt' in backup.userDirectory[0], false);
  assert.equal(h.data['audit-events'][0].action, 'exported');
});

test('refuses to sign or audit a backup when the AI credit ledger export is incomplete', async () => {
  const h = harness();
  h.stores.readAiCreditLedger = async () => {
    throw new Error('AI credit ledger changed during backup pagination');
  };
  const response = await handleBackupRoute(request(), h);
  assert.equal(response.status, 503);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.data['audit-events'], []);
});

test('fails closed when the tenant user store is missing and rejects cross-origin requests', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  const unavailable = await handleBackupRoute(request(), h);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, 'BACKUP_AUTH_STORE_UNAVAILABLE');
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
  const backup = await signedBackup({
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


test('rejects a validly signed backup from another tenant before reading or writing tenant data', async () => {
  const sourceBackup = await signedBackup({ tenantId: TENANT_A });
  const target = harness({ tenantId: TENANT_B });
  const before = structuredClone(target.data);
  const response = await handleBackupRoute(request('POST', { backup: sourceBackup }), target);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'BACKUP_TENANT_MISMATCH');
  assert.deepEqual(target.readCalls, ['users']);
  assert.deepEqual(target.writes, []);
  assert.deepEqual(target.data, before);
  assert.deepEqual(target.writtenFiles, []);
  assert.deepEqual(target.imported, []);
});

test('rejects a modified signed backup before staging files or mutating stores', async () => {
  const backup = await signedBackup();
  backup.workspace.clients.push({ id: 'tampered-client' });
  const h = harness();
  const before = structuredClone(h.data);
  const response = await handleBackupRoute(request('POST', { backup }), h);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'BACKUP_INTEGRITY_INVALID');
  assert.deepEqual(h.readCalls, ['users']);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.data, before);
  assert.deepEqual(h.writtenFiles, []);
});

test('rejects unbound legacy v1 backups rather than importing them into an arbitrary tenant', async () => {
  const backup = validBackup();
  backup.schemaVersion = 'recruitos-backup-v1';
  delete backup.tenantId;
  const h = harness();
  const response = await handleBackupRoute(request('POST', { backup }), h);
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'BACKUP_VERSION_UNSUPPORTED');
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.writtenFiles, []);
});

test('restore rolls back persisted stores and removes staged files after a write failure', async () => {
  const h = harness({ failWrite: 'settings' });
  const response = await handleBackupRoute(request('POST', { backup: await signedBackup({
    documents: [{ id: 'doc-1', title: 'New CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' }],
  }) }), h);
  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLED_BACK');
  assert.equal(result.recoveryRequired, false);
  assert.deepEqual(h.data.workspace, workspace);
  assert.deepEqual(h.data.documents, []);
  assert.deepEqual(h.removed, ['00000000-0000-4000-8000-000000000000']);
});

test('restores private files only when the storage adapter returns a UUID object key', async () => {
  const h = harness();
  const backup = await signedBackup({
    documents: [{ id: 'restored-doc', title: 'Restored CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' }],
  });
  const response = await handleBackupRoute(request('POST', { backup }), h);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.cleanupPending, 0);
  assert.equal(h.data.documents.length, 1);
  assert.equal(h.data.documents[0].privateFile, true);
  assert.match(h.data.documents[0].privateFileKey, /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  assert.equal(Object.hasOwn(h.data.documents[0], 'fileData'), false);
  assert.deepEqual(h.writtenFiles, [h.data.documents[0].privateFileKey]);
  assert.deepEqual(h.removed, []);
});

test('requires manual recovery when private-file staging returns a non-UUID object key', async () => {
  const h = harness({ invalidFileKeyAt: 0 });
  const backup = await signedBackup({
    documents: [{ id: 'restored-doc', title: 'Restored CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' }],
  });
  const response = await handleBackupRoute(request('POST', { backup }), h);
  const result = await response.json();
  assert.equal(response.status, 503);
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.failedCompensations, 1);
  assert.deepEqual(h.writtenFiles, ['invalid-file-0']);
  assert.deepEqual(h.removed, []);
  assert.deepEqual(h.writes, []);
});

test('waits for a slow sibling file stage to settle before compensating after another stage fails', async () => {
  const h = harness({ failFileWriteAt: 0, slowFileWriteAt: 1, fileWriteDelayMs: 20 });
  const backup = await signedBackup({
    documents: [
      { id: 'doc-1', title: 'First CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' },
      { id: 'doc-2', title: 'Second CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,Qg==' },
    ],
  });
  const response = await handleBackupRoute(request('POST', { backup }), h);
  const result = await response.json();
  assert.equal(response.status, 503);
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.failedCompensations, 1);
  assert.equal(h.fileWriteAttempts.value, 2);
  assert.deepEqual(h.writtenFiles, ['00000000-0000-4000-8000-000000000001']);
  assert.deepEqual(h.removed, ['00000000-0000-4000-8000-000000000001']);
  assert.deepEqual(h.writes, []);
});

test('reports incomplete recovery when a workspace-store compensation fails', async () => {
  const h = harness({ failWrite: 'settings', failRollbackWrite: 'workspace' });
  const response = await handleBackupRoute(request('POST', { backup: await signedBackup() }), h);
  const result = await response.json();
  assert.equal(response.status, 503);
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.failedCompensations, 1);
});

test('preserves staged private files when the documents-store rollback fails', async () => {
  const h = harness({ failWrite: 'settings', failRollbackWrite: 'documents' });
  const backup = await signedBackup({
    documents: [{
      id: 'restored-doc',
      title: 'Restored CV',
      type: 'Candidate CV',
      fileData: 'data:application/pdf;base64,QQ==',
    }],
  });

  const response = await handleBackupRoute(request('POST', { backup }), h);
  const result = await response.json();

  assert.equal(response.status, 503);
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.failedCompensations, 1);
  assert.equal(result.deferredFileCleanup, 1);
  assert.deepEqual(h.removed, []);
  assert.deepEqual(h.writtenFiles, ['00000000-0000-4000-8000-000000000000']);
  assert.equal(h.data.documents[0].title, 'Restored CV');
  assert.equal(h.data.documents[0].privateFileKey, '00000000-0000-4000-8000-000000000000');
});

test('reports pending superseded-file cleanup after a successful restore', async () => {
  const oldFileKey = 'f1c5e3d0-5b2a-4d4e-8f10-112233445588';
  const h = harness({
    initial: {
      documents: [{ id: 'old-doc', title: 'Old JD', type: 'Job Description', privateFile: true, privateFileKey: oldFileKey }],
    },
    failRemove: oldFileKey,
  });
  const response = await handleBackupRoute(request('POST', { backup: await signedBackup({ documents: [] }) }), h);
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.cleanupPending, 1);
  assert.deepEqual(h.data.documents, []);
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


test('rolls workspace stores and staged files back when the atomic AI ledger import RPC fails', async () => {
  const original = {
    workspace: { ...structuredClone(workspace), clients: [{ id: 'existing-client' }] },
    documents: [{ id: 'existing-doc', title: 'Existing JD', type: 'Job Description' }],
    roles: structuredClone(roles),
    settings: { legalName: 'Existing Agency' },
    'audit-events': [{ id: 'existing-audit-event', action: 'created' }],
  };
  const h = harness({ initial: structuredClone(original) });
  h.stores.importAiCreditLedger = async (entries) => {
    if (entries.length === 0) return { imported: 0, skipped: 0 };
    throw new Error('atomic ledger import RPC failed');
  };
  const backup = await signedBackup({
    workspace: { ...structuredClone(workspace), clients: [{ id: 'restored-client' }] },
    documents: [{
      id: 'restored-doc',
      title: 'Restored CV',
      type: 'Candidate CV',
      fileData: 'data:application/pdf;base64,QQ==',
    }],
  });

  const response = await handleBackupRoute(request('POST', { backup }), h);

  assert.equal(response.status, 503);
  const result = await response.json();
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.ledgerImportOutcomeUncertain, true);
  assert.deepEqual(h.data.workspace, original.workspace);
  assert.deepEqual(h.data.documents, original.documents);
  assert.deepEqual(h.data.roles, original.roles);
  assert.deepEqual(h.data.settings, original.settings);
  assert.deepEqual(h.data['audit-events'], original['audit-events']);
  assert.deepEqual(h.writtenFiles, ['00000000-0000-4000-8000-000000000000']);
  assert.deepEqual(h.removed, ['00000000-0000-4000-8000-000000000000']);
  assert.deepEqual(h.imported, []);
});


test('does not claim full rollback when the append-only ledger import response is lost after a possible commit', async () => {
  const originalWorkspace = structuredClone(workspace);
  const h = harness({ initial: { workspace: { ...structuredClone(workspace), clients: [{ id: 'before' }] } } });
  h.stores.importAiCreditLedger = async (entries) => {
    if (entries.length === 0) return { imported: 0, skipped: 0 };
    h.imported.push(...entries);
    throw new Error('connection lost after the database may have committed');
  };
  const response = await handleBackupRoute(request('POST', { backup: await signedBackup({
    workspace: { ...structuredClone(workspace), clients: [{ id: 'after' }] },
  }) }), h);
  const result = await response.json();
  assert.equal(response.status, 503);
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.ledgerImportOutcomeUncertain, true);
  assert.equal(result.failedCompensations, 1);
  assert.equal(h.imported.length, 1);
  assert.deepEqual(h.data.workspace, { ...originalWorkspace, clients: [{ id: 'before' }] });
});

test('fails before reading or staging restore state when the atomic ledger RPC is unavailable', async () => {
  const h = harness();
  h.stores.importAiCreditLedger = undefined;
  const response = await handleBackupRoute(request('POST', { backup: await signedBackup() }), h);

  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'BACKUP_LEDGER_IMPORT_UNAVAILABLE');
  assert.deepEqual(h.readCalls, ['users']);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.writtenFiles, []);
  assert.deepEqual(h.imported, []);
});


test('fails before workspace reads and file staging when the ledger RPC migration is unavailable', async () => {
  const h = harness();
  h.stores.importAiCreditLedger = async (entries) => {
    assert.deepEqual(entries, []);
    throw new Error('PostgREST RPC not found');
  };
  const response = await handleBackupRoute(request('POST', { backup: await signedBackup() }), h);

  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'BACKUP_LEDGER_IMPORT_UNAVAILABLE');
  assert.deepEqual(h.readCalls, ['users']);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.writtenFiles, []);
  assert.deepEqual(h.imported, []);
});


test('cleans known staged files when a sibling returns an unresolved non-UUID key', async () => {
  const h = harness({ invalidFileKeyAt: 0 });
  const backup = await signedBackup({
    documents: [
      { id: 'unknown-doc', title: 'Unknown staged CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,QQ==' },
      { id: 'known-doc', title: 'Known staged CV', type: 'Candidate CV', fileData: 'data:application/pdf;base64,Qg==' },
    ],
  });

  const response = await handleBackupRoute(request('POST', { backup }), h);
  const result = await response.json();

  assert.equal(response.status, 503);
  assert.equal(result.code, 'BACKUP_RESTORE_ROLLBACK_INCOMPLETE');
  assert.equal(result.recoveryRequired, true);
  assert.equal(result.failedCompensations, 1);
  assert.equal(h.fileWriteAttempts.value, 2);
  assert.deepEqual(h.writtenFiles, [
    'invalid-file-0',
    '00000000-0000-4000-8000-000000000001',
  ]);
  assert.deepEqual(h.removed, ['00000000-0000-4000-8000-000000000001']);
  assert.deepEqual(h.writes, []);
  assert.deepEqual(h.data.documents, []);
  assert.deepEqual(h.imported, []);
});
