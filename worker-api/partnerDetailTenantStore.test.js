import assert from 'node:assert/strict';
import test from 'node:test';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};

test('partner detail adapter calls the fixed-tenant RPC and returns a minimized recruiter record', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { path: new URL(url).pathname, body: JSON.parse(init.body) };
      return Response.json({
        projection_ready: true,
        total: 1,
        rows: [{ id: 'recruiter-1', recruiterCode: 'REC-001', status: 'Active', specialties: ['SaaS'], target: 8, createdAt: null, updatedAt: null }],
      });
    },
  });
  const result = await repository.getPartnerRegistryRecord('recruiters', 'recruiter-1');
  assert.equal(captured.path, '/rest/v1/rpc/recruitos_get_partner_workspace_record');
  assert.deepEqual(captured.body, {
    p_tenant_id: config.tenantId, p_view: 'recruiters', p_record_id: 'recruiter-1',
  });
  assert.equal(result.record.recruiterCode, 'REC-001');
  assert.equal(result.record.name, undefined);
});

test('partner detail adapter preserves explicit incomplete marker without inventing a row', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ projection_ready: false, total: 0, rows: [] }),
  });
  const result = await repository.getPartnerRegistryRecord('vendors', 'vendor-1');
  assert.equal(result.projectionReady, false);
  assert.equal(result.record, null);
});

test('partner detail adapter rejects invalid view and ID before network access', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.getPartnerRegistryRecord('invoices', 'invoice-1'), /query is invalid/i);
  await assert.rejects(repository.getPartnerRegistryRecord('vendors', '../vendor-1'), /query is invalid/i);
  await assert.rejects(repository.getPartnerRegistryRecord('vendors', ' vendor-1'), /query is invalid/i);
  assert.equal(called, false);
});
