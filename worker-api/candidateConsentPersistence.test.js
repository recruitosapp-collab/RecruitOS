import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const serviceKey = 'fake-service-role-key-for-tests';
const workspace = { candidates: [{ id: 'candidate-1' }], interviews: [] };
const event = { id: '5a6c1d6e-0e8d-4f8d-9c1a-123456789abc', action: 'captured', candidateId: 'candidate-1', actorId: 'owner-1', at: '2026-11-28T00:00:00.000Z' };

function repository(responseBody = { saved: true, duplicate: false }, status = 200) {
  const calls = [];
  const repo = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: serviceKey,
    tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(responseBody), { status, headers: { 'Content-Type': 'application/json' } });
    },
  });
  return { repo, calls };
}

test('candidate consent RPC binds the tenant and sends the compare-and-write payload', async () => {
  const h = repository();
  const audit = [{ id: 'audit-1', action: 'consent_captured', entityType: 'Candidate', entityId: 'candidate-1', actorId: 'owner-1' }];
  const result = await h.repo.writeCandidateConsentAndAudit({ candidates: [{ id: 'candidate-1' }] }, workspace, event, audit);
  assert.deepEqual(result, { saved: true, duplicate: false, reason: null });
  assert.equal(h.calls.length, 1);
  assert.equal(new URL(h.calls[0].url).pathname, '/rest/v1/rpc/recruitos_record_candidate_consent');
  const body = JSON.parse(h.calls[0].init.body);
  assert.equal(body.p_tenant_id, tenantId);
  assert.deepEqual(body.p_consent_event, event);
  assert.deepEqual(body.p_audit_events, audit);
  assert.equal(h.calls[0].init.headers.Authorization, 'Bearer ' + serviceKey);
});

test('candidate consent RPC preserves idempotent duplicate responses', async () => {
  const h = repository({ saved: true, duplicate: true });
  const result = await h.repo.writeCandidateConsentAndAudit({ candidates: [] }, workspace, event, []);
  assert.deepEqual(result, { saved: true, duplicate: true, reason: null });
});

test('candidate consent RPC returns an optimistic conflict without changing tenant binding', async () => {
  const h = repository({ saved: false, reason: 'conflict' });
  const result = await h.repo.writeCandidateConsentAndAudit({ candidates: [] }, workspace, event, []);
  assert.deepEqual(result, { saved: false, duplicate: false, reason: 'conflict' });
  assert.equal(JSON.parse(h.calls[0].init.body).p_tenant_id, tenantId);
});

test('document audit RPC uses the same fixed tenant and validates array payloads', async () => {
  const h = repository({ saved: true });
  const docs = [{ id: 'cv-1' }];
  const events = [{ id: 'audit-1', action: 'updated' }];
  const result = await h.repo.writeDocumentsAndAudit([], docs, events);
  assert.deepEqual(result, { saved: true, reason: null });
  assert.equal(new URL(h.calls[0].url).pathname, '/rest/v1/rpc/recruitos_update_documents_with_audit');
  assert.equal(JSON.parse(h.calls[0].init.body).p_tenant_id, tenantId);
  await assert.rejects(() => h.repo.writeDocumentsAndAudit(null, docs, events), /invalid/i);
});

test('tenant store rejects invalid tenant IDs before any request', () => {
  assert.throws(() => createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: serviceKey,
    tenantId: 'not-a-uuid',
    fetchImpl: async () => { throw new Error('must not fetch'); },
  }), /tenant ID/i);
});

test('atomic persistence rejects unsuccessful Supabase responses', async () => {
  const h = repository({ message: 'unavailable' }, 503);
  await assert.rejects(() => h.repo.writeCandidateConsentAndAudit({ candidates: [] }, workspace, event, []), /HTTP 503/);
});
