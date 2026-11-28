import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
const eventId = '00000000-0000-4000-8000-000000000001';
const terms = {
  agreement: 'Master Services Agreement', type: 'MSA', fee_model: 'Contingency percentage',
  fee_rate: 8.33, fixed_fee: 0, retainer_amount: 0, shortlist_amount: 0,
  completion_amount: 0, staffing_rate: 0, staffing_unit: '', payment_terms: '60 days',
  replacement_days: 90, notice_period: '', start_date: '2026-01-01',
  end_date: '2026-12-31', annual_value: 0, currency: 'INR', status: 'Active',
};
const record = {
  id: 'agreement-1', agreement_code: 'AGR-001', client_id: 'client-1',
  client_name: 'Acme India', agreement_name: 'Master Services Agreement',
  agreement_type: 'MSA', status: 'Active', currency: 'INR',
  fee_model: 'Contingency percentage', fee_rate_basis_points: 833,
  fixed_fee_minor: 0, retainer_amount_minor: 0, shortlist_amount_minor: 0,
  completion_amount_minor: 0, staffing_rate_minor: 0, staffing_unit: '',
  payment_terms: '60 days', replacement_days: 90, notice_period: '',
  effective_date: '2026-01-01', expiry_date: '2026-12-31', annual_value_minor: 0,
  current_version: 1, approved_at: '2026-01-01T10:00:00Z',
  created_at: '2025-12-20T10:00:00Z', updated_at: '2026-01-01T10:00:00Z',
  version_count: 1, event_count: 1, latest_event_at: '2026-01-01T10:00:00Z',
  versions: [{ version_no: 1, status: 'Active', created_at: '2026-01-01T10:00:00Z', terms }],
  history: [{ event_id: eventId, status: 'Active', occurred_at: '2026-01-01T10:00:00Z' }],
};

test('agreement detail RPC adapter uses only its configured tenant and strict response normalizer', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ projection_ready: true, record });
    },
  });
  const result = await repository.getAgreementRegistryRecord('agreement-1');
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_get_agreement_registry_record');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId,
    p_agreement_id: 'agreement-1',
  });
  assert.equal(result.record.agreementCode, 'AGR-001');
  assert.equal(result.record.clientName, 'Acme India');
  assert.equal(result.record.history[0].eventId, eventId);
});

test('agreement detail adapter rejects path separators and control characters before fetch', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: false, record: null }); },
  });
  await assert.rejects(repository.getAgreementRegistryRecord('agreement/1'), /detail query is invalid/);
  await assert.rejects(repository.getAgreementRegistryRecord('agreement\\1'), /detail query is invalid/);
  await assert.rejects(repository.getAgreementRegistryRecord('bad\nid'), /detail query is invalid/);
  assert.equal(called, false);
});
