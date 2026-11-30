import test from 'node:test';
import assert from 'node:assert/strict';
import { handleBackupRoute } from './backupRoutes.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const owner = { id: '22222222-2222-4222-8222-222222222222', name: 'Owner', email: 'owner@example.test', active: true, isOwner: true, roleId: 'owner', createdAt: '2026-11-01T00:00:00Z' };
const member = { id: '33333333-3333-4333-8333-333333333333', name: 'Member', email: 'member@example.test', active: true, isOwner: false, roleId: 'viewer' };
const roles = [{ id: 'owner', name: 'Owner', modules: ['Requirements'], canEdit: true, canManageTeam: true }, { id: 'viewer', name: 'Viewer', modules: [], canEdit: false, canManageTeam: false }];
function harness({ actor = owner, large = false, session: sessionOverride } = {}) {
  const writes = [];
  const calls = { storeReads: 0, sessionReads: 0 };
  const session = sessionOverride === undefined ? { userId: actor.id, expiresAt: Date.now() + 60_000 } : sessionOverride;
  const stores = {
    async readStore(key) {
      calls.storeReads += 1;
      if (key === 'users') return [owner, member];
      if (key === 'workspace') return { clients: [], requirements: [{ id: 'job-1' }], candidates: [], interviews: [], workspaceData: {} };
      if (key === 'documents') return [{ id: 'doc-1', title: 'Agreement', type: 'Client Agreement', privateFile: true, privateFileKey: '44444444-4444-4444-8444-444444444444', mimeType: 'application/pdf' }];
      if (key === 'roles') return roles;
      if (key === 'settings') return { billing: { planId: 'growth' } };
      if (key === 'audit-events') return [];
      return null;
    },
    async writeStore(key, value) { writes.push({ key, value }); },
  };
  const sessions = { async get() { calls.sessionReads += 1; return session; }, async revoke() {} };
  const files = { async read() { return large ? 'data:application/pdf;base64,' + 'A'.repeat(50_000_100) : 'data:application/pdf;base64,JVBERi0='; } };
  const aiCredits = { async readLedger() { return [{ id: 'ledger-1', type: 'grant', bucket: 'included', creditsDelta: 10, month: '2026-11', idempotencyKey: 'grant:1' }]; } };
  const backupIntegrity = { async sign(payload) { return { algorithm: 'HMAC-SHA-256', keyVersion: 1, signature: 'signature', tenantId: payload.tenantId }; } };
  return { stores, sessions, files, aiCredits, backupIntegrity, tenantId, writes, calls };
}
function request(origin = 'https://recruitos.example') { return new Request('https://recruitos.example/api/backup', { headers: { Cookie: 'recruitos_session=valid', Origin: origin } }); }

test('backup export is owner-only, tenant-bound, signed and includes hydrated private files', async () => {
  const h = harness();
  const response = await handleBackupRoute(request(), h);
  assert.equal(response.status, 200);
  const { backup } = await response.json();
  assert.equal(backup.schemaVersion, 'recruitos-backup-v2');
  assert.equal(backup.tenantId, tenantId);
  assert.equal(backup.documents[0].fileData, 'data:application/pdf;base64,JVBERi0=');
  assert.equal(backup.userDirectory.length, 2);
  assert.equal(backup.userDirectory[0].permissions.canManageTeam, true);
  assert.equal(backup.integrity.algorithm, 'HMAC-SHA-256');
  assert.deepEqual(backup.workspace.workspaceData, { Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [] });
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].key, 'audit-events');
  assert.equal(backup.auditEvents[0].action, 'exported');
});

test('backup export rejects missing durable sessions before reading tenant users or workspace data', async () => {
  const h = harness({ session: null });
  const response = await handleBackupRoute(request(), h);
  assert.equal(response.status, 401);
  assert.equal(h.calls.sessionReads, 1);
  assert.equal(h.calls.storeReads, 0);
  assert.equal(h.writes.length, 0);
});

test('backup export denies non-owner and cross-origin requests before reading workspace data', async () => {
  const h = harness({ actor: member });
  assert.equal((await handleBackupRoute(request(), h)).status, 403);
  assert.equal(h.writes.length, 0);
  const ownerHarness = harness();
  assert.equal((await handleBackupRoute(request('https://evil.example'), ownerHarness)).status, 403);
  assert.equal(ownerHarness.writes.length, 0);
});

test('backup export rejects oversized payloads without writing an audit event', async () => {
  const h = harness({ large: true });
  const response = await handleBackupRoute(request(), h);
  assert.equal(response.status, 413);
  assert.equal(h.writes.length, 0);
});
