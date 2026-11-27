import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const agreement = {
  id: 'agreement-1', recordCode: 'AGR-001', clientId: 'client-1', client: 'Acme India',
  agreement: 'Acme MSA', type: 'MSA', status: 'Active', feeModel: 'Contingency percentage',
  feeRate: 8.33, fixedFee: 0, retainerAmount: 0, shortlistAmount: 0, completionAmount: 0,
  staffingRate: 0, staffingUnit: '', paymentTerms: 'Net 30', replacementDays: 90,
  noticePeriod: '30 days', startDate: '2026-01-01', endDate: '2027-01-01', value: 100000,
  currency: 'INR', currentVersion: 2, versionCount: 2, eventCount: 3,
};

test('Worker tenant store calls the agreement RPC with its server-bound tenant and bounded filters', async () => {
  const calls = [];
  const stores = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-service-role-key',
    tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ rows: [agreement], total: 1, projection_ready: true }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      });
    },
  });
  const page = await stores.listAgreementRegistry({
    query: 'Acme', status: 'Active', type: 'MSA', clientId: 'client-1',
    effectiveFrom: '2026-01-01', effectiveTo: null, expiryFrom: null, expiryTo: '2027-12-31',
    page: 1, pageSize: 25, offset: 0,
  });
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).pathname, '/rest/v1/rpc/recruitos_list_agreement_registry');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.p_tenant_id, tenantId);
  assert.equal(body.p_query, 'Acme');
  assert.equal(body.p_status, 'Active');
  assert.equal(body.p_type, 'MSA');
  assert.equal(body.p_client_id, 'client-1');
  assert.equal(body.p_effective_from, '2026-01-01');
  assert.equal(body.p_expiry_to, '2027-12-31');
  assert.equal(page.rows[0].id, 'agreement-1');
  assert.equal(page.projectionReady, true);
});

test('Worker tenant store rejects invalid agreement query before issuing a database request', async () => {
  let calls = 0;
  const stores = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-service-role-key',
    tenantId,
    fetchImpl: async () => { calls += 1; return new Response('{}', { status: 200 }); },
  });
  await assert.rejects(() => stores.listAgreementRegistry({ page: 0, pageSize: 25, offset: 0 }));
  assert.equal(calls, 0);
});
