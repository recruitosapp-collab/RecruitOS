import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';

test('tenant store sends candidate consent only through the configured tenant RPC', async () => {
  let call;
  const repository = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'test-service-role',
    tenantId,
    fetchImpl: async (url, init) => {
      call = { url: new URL(url), init };
      return new Response(JSON.stringify({ saved: true, duplicate: false, event_id: '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b781' }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const expected = { candidates: [] };
  const workspace = { candidates: [{ id: 'candidate-1', consentStatus: 'Captured' }] };
  const auditEvents = [{ id: 'event-audit', action: 'consent_captured', entityType: 'Candidate', entityId: 'candidate-1' }];
  const consentEvent = { event_id: '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b781', candidate_record_id: 'candidate-1', action: 'captured' };
  const result = await repository.writeCandidateConsentAndAudit(expected, workspace, auditEvents, consentEvent);
  assert.equal(result.saved, true);
  assert.equal(call.url.pathname, '/rest/v1/rpc/recruitos_record_candidate_consent');
  const body = JSON.parse(call.init.body);
  assert.equal(body.p_tenant_id, tenantId);
  assert.deepEqual(body.p_expected_workspace, expected);
  assert.deepEqual(body.p_workspace, workspace);
  assert.deepEqual(body.p_audit_events, auditEvents);
  assert.deepEqual(body.p_consent_event, consentEvent);
});

test('tenant store rejects malformed consent transaction input before network access', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-staging.supabase.co',
    serviceRoleKey: 'test-service-role',
    tenantId,
    fetchImpl: async () => { called = true; return new Response('{}', { status: 200 }); },
  });
  await assert.rejects(() => repository.writeCandidateConsentAndAudit(null, {}, [], {}), /transaction is invalid/i);
  assert.equal(called, false);
});
