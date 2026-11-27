import assert from 'node:assert/strict';
import test from 'node:test';
import { createTenantStoreRepository } from './tenantStore.js';

const tenantId = '11111111-1111-4111-8111-111111111111';
const row = {
  id: 'agreement-1', recordCode: 'AGR-001', clientId: 'client-1', client: 'Acme India',
  agreement: 'Acme MSA', type: 'MSA', status: 'Active', currency: 'INR', currentVersion: 1,
  feeRate: 8.33, fixedFee: 0, retainerAmount: 0, shortlistAmount: 0, completionAmount: 0,
  staffingRate: 0, value: 100000, replacementDays: 90, versionCount: 1, eventCount: 1,
};
const response = (payload) => ({ ok: true, status: 200, async json() { return payload; } });
const repository = (fetchImpl) => createTenantStoreRepository({
  supabaseUrl: 'https://recruitos-test.supabase.co', serviceRoleKey: 'unit-test-service-key', tenantId, fetchImpl,
});

test('agreement export adapter sends only its closure tenant and bounded filters to the RPC', async () => {
  let captured;
  const store = repository(async (url, init) => { captured = { url: new URL(url), init }; return response({ rows: [row], total: 1, projection_ready: true, too_many: false }); });
  const result = await store.exportAgreementRegistry({ query: 'Acme', status: 'Active', type: 'MSA', clientId: 'client-1', maxRows: 5000 });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_export_agreement_registry');
  assert.equal(captured.init.method, 'POST');
  const body = JSON.parse(captured.init.body);
  assert.equal(body.p_tenant_id, tenantId);
  assert.equal(body.p_query, 'Acme');
  assert.equal(body.p_status, 'Active');
  assert.equal(body.p_max_rows, 5000);
  assert.equal(Object.hasOwn(body, 'tenantId'), false);
  assert.equal(result.rows[0].id, 'agreement-1');
});

test('agreement export adapter rejects invalid caps before any network call', async () => {
  let calls = 0;
  const store = repository(async () => { calls += 1; return response({}); });
  await assert.rejects(store.exportAgreementRegistry({ maxRows: 5001 }));
  assert.equal(calls, 0);
});

test('agreement export adapter preserves explicit over-limit and incomplete-projection markers', async () => {
  const tooMany = repository(async () => response({ rows: [], total: 5001, projection_ready: true, too_many: true }));
  assert.equal((await tooMany.exportAgreementRegistry({ maxRows: 5000 })).tooMany, true);
  const incomplete = repository(async () => response({ rows: [], total: 0, projection_ready: false, too_many: false }));
  assert.equal((await incomplete.exportAgreementRegistry({ maxRows: 5000 })).projectionReady, false);
});

test('agreement export adapter rejects malformed or partial relational responses', async () => {
  const malformed = repository(async () => response({ rows: [row], total: 2, projection_ready: true, too_many: false }));
  await assert.rejects(malformed.exportAgreementRegistry({ maxRows: 5000 }));
});
