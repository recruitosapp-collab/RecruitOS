import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
const query = {
  view: 'invoices', query: 'Northstar', status: 'Sent', clientId: 'client-1',
  invoiceId: null, agreementId: null, candidateId: null, ownerId: null, owner: null,
  dateFrom: '2026-11-01', dateTo: '2026-11-30', followUpFrom: null, followUpTo: null,
  page: 1, pageSize: 25, offset: 0,
};
const row = {
  id: 'invoice-1', invoice: 'INV-001', clientId: 'client-1', client: 'Northstar',
  amount: 1180, status: 'Sent', issued: '2026-11-01',
};

test('calls the tenant-bound finance registry RPC with validated filters', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ projection_ready: true, total: 1, rows: [row] });
    },
  });
  const page = await repository.listFinanceRegistry(query);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_list_finance_workspace_registry');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId, p_view: 'invoices', p_query: 'Northstar', p_status: 'Sent',
    p_client_id: 'client-1', p_invoice_id: null, p_agreement_id: null, p_candidate_id: null,
    p_owner_id: null, p_owner: null, p_date_from: '2026-11-01', p_date_to: '2026-11-30',
    p_follow_up_from: null, p_follow_up_to: null, p_limit: 25, p_offset: 0,
  });
  assert.equal(page.projectionReady, true);
  assert.equal(page.rows[0].invoice, 'INV-001');
});

test('passes the legacy collection owner name to the tenant RPC', async () => {
  let body;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      body = JSON.parse(init.body);
      return Response.json({ projection_ready: true, total: 0, rows: [] });
    },
  });
  const collectionQuery = { ...query, view: 'collections', status: 'Partial', owner: 'Finance Team', agreementId: null, candidateId: null };
  const page = await repository.listFinanceRegistry(collectionQuery);
  assert.equal(body.p_view, 'collections');
  assert.equal(body.p_owner, 'Finance Team');
  assert.equal(page.total, 0);
});

test('rejects invalid finance query before calling Supabase', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.listFinanceRegistry({ ...query, view: 'payments' }), /query is invalid/i);
  await assert.rejects(repository.listFinanceRegistry({ ...query, pageSize: 51 }), /query is invalid/i);
  assert.equal(called, false);
});

test('fails closed on invalid RPC page and does not expose upstream response bodies', async () => {
  const malformed = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ projection_ready: true, total: 2, rows: [] }),
  });
  await assert.rejects(malformed.listFinanceRegistry(query), /invalid page size/i);
  const failed = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('private SQL detail', { status: 500 }),
  });
  await assert.rejects(failed.listFinanceRegistry(query), (error) => {
    assert.match(error.message, /HTTP 500/);
    assert.doesNotMatch(error.message, /private SQL detail|server-only-test-secret/);
    return true;
  });
});
