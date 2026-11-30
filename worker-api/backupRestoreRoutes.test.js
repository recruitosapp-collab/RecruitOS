import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBackupRestoreRoute } from './backupRestoreRoutes.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const actorId = '22222222-2222-4222-8222-222222222222';
const oldFileId = '33333333-3333-4333-8333-333333333333';
const modules = ['Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews', 'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors', 'Reports', 'AI Assistant', 'Settings'];
const owner = { id: actorId, name: 'Owner', email: 'owner@example.test', active: true, isOwner: true };
const workspace = { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: { Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [] } };
const ownerRole = { id: 'owner', name: 'Agency Owner', modules, canEdit: true, canManageTeam: true };
function payload(overrides = {}) {
  return {
    schemaVersion: 'recruitos-backup-v2', tenantId, exportedAt: '2026-11-30T00:00:00.000Z',
    workspace,
    documents: [{ id: 'doc-1', title: 'Agreement', type: 'Client Agreement', privateFile: true, privateFileKey: oldFileId, fileData: 'data:application/pdf;base64,JVBERi0=' }],
    roles: [ownerRole], settings: { timezone: 'UTC', billing: { planId: 'free' } },
    aiCreditLedger: [], auditEvents: [], userDirectory: [{ ...owner, roleId: 'owner' }],
    ...overrides,
  };
}
function harness(options = {}) {
  const reads = [], writes = [], uploads = [], removals = [];
  const users = options.users || [owner];
  const current = {
    workspace: { ...workspace, clients: [{ id: 'existing-client' }] },
    documents: [{ id: 'old-doc', title: 'Old', type: 'Client Agreement', privateFile: true, privateFileKey: oldFileId }],
    roles: [ownerRole],
    settings: { timezone: 'Asia/Kolkata', billing: { subscription: { status: 'active', planId: 'growth' }, pendingPayments: [{ orderId: 'pending-1' }] } },
  };
  const stores = {
    async readStore(key) { reads.push(key); return key === 'users' ? users : (current[key] ?? null); },
    async restoreWorkspaceBackupWithAudit(input) {
      writes.push(input);
      if (options.rpcError) throw new Error('simulated ambiguous RPC response');
      return options.rpcResult || { saved: true, restoredAt: '2026-11-30T00:00:00.000Z' };
    },
  };
  const files = {
    async write(dataUrl, id) {
      uploads.push({ dataUrl, id });
      if (options.uploadError) throw new Error('simulated upload failure');
      return { privateFile: true, privateFileKey: id, fileSize: 5, mimeType: 'application/pdf' };
    },
    async remove(id) {
      removals.push(id);
      if (options.removeError) throw new Error('simulated cleanup failure');
      return { deleted: true };
    },
  };
  const sessions = {
    async get() {
      if (options.session === null) return null;
      return { userId: options.sessionUserId || users[0]?.id || owner.id, expiresAt: Date.now() + 60_000 };
    },
    async revoke() {},
  };
  const backupIntegrity = { async verify() { return options.signatureValid !== false; } };
  const request = (backup = payload(), origin = 'https://recruitos.example') => new Request(
    'https://recruitos.example/api/backup/restore',
    { method: 'POST', headers: { Cookie: 'recruitos_session=valid', Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ backup: { ...backup, integrity: { algorithm: 'HMAC-SHA-256', keyVersion: 1, signature: 'A'.repeat(43) } } }) },
  );
  return { reads, writes, uploads, removals, stores, files, sessions, backupIntegrity, request };
}

test('restores a signed same-tenant v2 backup through one owner RPC and encrypted file preparation', async () => {
  const h = harness();
  const response = await handleBackupRestoreRoute(h.request(), {
    sessions: h.sessions, stores: h.stores, files: h.files, backupIntegrity: h.backupIntegrity,
    tenantId, now: () => Date.parse('2026-11-30T00:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.ok, true);
  assert.equal(result.cleanupPending, false);
  assert.equal(h.uploads.length, 1);
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].documents[0].privateFileKey, h.uploads[0].id);
  assert.equal(h.writes[0].settings.billing.subscription.status, 'active');
  assert.equal(h.writes[0].settings.billing.pendingPayments[0].orderId, 'pending-1');
  assert.equal(h.writes[0].roles[0].modules.length, modules.length);
  assert.equal(h.writes[0].auditEvent.action, 'restored');
  assert.equal(h.writes[0].auditEvent.actorId, actorId);
  assert.deepEqual(h.removals, [oldFileId]);
});

test('rejects cross-tenant, legacy v1 and invalid-signature backups before file uploads', async () => {
  for (const [bad, options] of [
    [payload({ tenantId: '44444444-4444-4444-8444-444444444444' }), {}],
    [payload({ schemaVersion: 'recruitos-backup-v1', tenantId: undefined }), {}],
    [payload(), { signatureValid: false }],
  ]) {
    const h = harness(options);
    const response = await handleBackupRestoreRoute(h.request(bad), {
      sessions: h.sessions, stores: h.stores, files: h.files, backupIntegrity: h.backupIntegrity, tenantId,
    });
    assert.equal(response.status, 400);
    assert.equal(h.uploads.length, 0);
    assert.equal(h.writes.length, 0);
  }
});

test('denies non-owner and expired sessions before reading workspace snapshots', async () => {
  const member = { id: '55555555-5555-4555-8555-555555555555', name: 'Member', active: true, isOwner: false };
  const denied = harness({ users: [member] });
  const deniedResponse = await handleBackupRestoreRoute(denied.request(), {
    sessions: denied.sessions, stores: denied.stores, files: denied.files, backupIntegrity: denied.backupIntegrity, tenantId,
  });
  assert.equal(deniedResponse.status, 403);
  assert.equal(denied.reads.filter((key) => key !== 'users').length, 0);

  const expired = harness({ session: null });
  const expiredResponse = await handleBackupRestoreRoute(expired.request(), {
    sessions: expired.sessions, stores: expired.stores, files: expired.files, backupIntegrity: expired.backupIntegrity, tenantId,
  });
  assert.equal(expiredResponse.status, 401);
  assert.equal(expired.reads.filter((key) => key !== 'users').length, 0);
});

test('requires same-origin and rejects malformed AI ledger entries before storage writes', async () => {
  const h = harness();
  const crossOrigin = await handleBackupRestoreRoute(h.request(payload(), 'https://evil.example'), {
    sessions: h.sessions, stores: h.stores, files: h.files, backupIntegrity: h.backupIntegrity, tenantId,
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(h.reads.length, 0);

  const invalid = payload({ aiCreditLedger: [{
    id: '66666666-6666-4666-8666-666666666666', type: 'usage', bucket: 'included',
    creditsDelta: 1, month: '2026-11', idempotencyKey: 'usage:1', createdAt: '2026-11-30T00:00:00.000Z',
  }] });
  const invalidHarness = harness();
  const invalidResponse = await handleBackupRestoreRoute(invalidHarness.request(invalid), {
    sessions: invalidHarness.sessions, stores: invalidHarness.stores, files: invalidHarness.files,
    backupIntegrity: invalidHarness.backupIntegrity, tenantId,
  });
  assert.equal(invalidResponse.status, 400);
  assert.equal(invalidHarness.uploads.length, 0);
});

test('cleans staged files on upload failure or CAS conflict', async () => {
  const upload = harness({ uploadError: true });
  const uploadResponse = await handleBackupRestoreRoute(upload.request(), {
    sessions: upload.sessions, stores: upload.stores, files: upload.files, backupIntegrity: upload.backupIntegrity, tenantId,
  });
  assert.equal(uploadResponse.status, 503);
  assert.equal(upload.writes.length, 0);
  assert.equal(upload.removals.length, 1);

  const conflict = harness({ rpcResult: { saved: false, reason: 'conflict' } });
  const conflictResponse = await handleBackupRestoreRoute(conflict.request(), {
    sessions: conflict.sessions, stores: conflict.stores, files: conflict.files, backupIntegrity: conflict.backupIntegrity, tenantId,
  });
  assert.equal(conflictResponse.status, 409);
  assert.equal(conflict.removals.length, 1);
});

test('retains staged files when RPC outcome is ambiguous and reports post-commit cleanup failures', async () => {
  const ambiguous = harness({ rpcError: true });
  const ambiguousResponse = await handleBackupRestoreRoute(ambiguous.request(), {
    sessions: ambiguous.sessions, stores: ambiguous.stores, files: ambiguous.files, backupIntegrity: ambiguous.backupIntegrity, tenantId,
  });
  assert.equal(ambiguousResponse.status, 503);
  assert.equal((await ambiguousResponse.json()).restoreOutcomeUnknown, true);
  assert.equal(ambiguous.removals.length, 0);

  const cleanup = harness({ removeError: true });
  const cleanupResponse = await handleBackupRestoreRoute(cleanup.request(), {
    sessions: cleanup.sessions, stores: cleanup.stores, files: cleanup.files, backupIntegrity: cleanup.backupIntegrity, tenantId,
  });
  assert.equal(cleanupResponse.status, 200);
  assert.equal((await cleanupResponse.json()).cleanupPending, true);
});
