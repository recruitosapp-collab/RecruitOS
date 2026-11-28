import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};

const record = {
  id: 'placement-1', record_code: 'PLC-001', candidate_id: 'candidate-1',
  client_id: 'client-1', client_name: 'Acme India', requirement_id: 'req-1',
  role: 'Sales Development Representative', recruiter_id: 'recruiter-1', vendor_id: null,
  status: 'Joined', offered_ctc: 900000, placement_fee: 74970, currency: 'INR',
  offer_date: '2026-11-01', joining_date: '2026-11-15', guarantee_days: 90,
  guarantee_until: '2027-02-13', offer_checklist: [], offer_checklist_history: [],
  replacement_case_status: 'Not applicable', replacement_case_id: null,
  replacement_reported_at: null, replacement_opened_at: null, replacement_closed_at: null,
  replacement_case_history: [], created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-15T10:00:00Z',
};

test('reads one placement through the configured tenant RPC and passes the PII gate explicitly', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ projection_ready: true, record: { ...record, candidate_name: 'A Candidate' } });
    },
  });
  const result = await repository.getPlacementRegistryRecord('placement-1', { includeCandidatePii: true });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_get_placement_registry_record');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId,
    p_placement_id: 'placement-1',
    p_include_candidate_pii: true,
  });
  assert.equal(result.record.candidateName, 'A Candidate');
  assert.equal(result.record.clientName, 'Acme India');
  assert.equal(result.record.offerChecklistHistory.length, 0);
});

test('does not request or accept candidate PII without the explicit server-side flag', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = JSON.parse(init.body);
      return Response.json({ projection_ready: true, record });
    },
  });
  const result = await repository.getPlacementRegistryRecord('placement-1');
  assert.equal(captured.p_include_candidate_pii, false);
  assert.equal(result.record.candidateName, undefined);
});

test('rejects malformed placement ids and unknown PII options before making a request', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: false, record: null }); },
  });
  await assert.rejects(repository.getPlacementRegistryRecord('bad/id'), /detail query is invalid/);
  await assert.rejects(repository.getPlacementRegistryRecord('placement-1', { includeCandidatePii: 'yes' }), /detail query is invalid/);
  await assert.rejects(repository.getPlacementRegistryRecord('placement-1', { tenantId: 'other-tenant' }), /detail query is invalid/);
  assert.equal(called, false);
});
