import assert from 'node:assert/strict';
import test from 'node:test';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};

test('client detail adapter calls the fixed-tenant RPC and returns a company-only record', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { path: new URL(url).pathname, body: JSON.parse(init.body) };
      return Response.json({
        projection_ready: true,
        total: 1,
        rows: [{
          id: 'client-1', clientCode: 'CLI-001', companyName: 'Acme India', name: 'Acme India',
          industry: 'Technology', companySize: '51-200', status: 'Active',
          pipelineStage: 'Qualified', ownerId: 'owner-1', source: 'Referral',
          createdAt: null, updatedAt: null,
        }],
      });
    },
  });
  const result = await repository.getClientRegistryRecord('client-1');
  assert.equal(captured.path, '/rest/v1/rpc/recruitos_get_client_registry_record');
  assert.deepEqual(captured.body, { p_tenant_id: config.tenantId, p_record_id: 'client-1' });
  assert.equal(result.record.companyName, 'Acme India');
  assert.equal(result.record.email, undefined);
});

test('client detail adapter preserves only the explicit incomplete marker', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ projection_ready: false, total: 0, rows: [] }),
  });
  const result = await repository.getClientRegistryRecord('client-1');
  assert.equal(result.projectionReady, false);
  assert.equal(result.record, null);
});

test('client detail adapter rejects invalid IDs before making a Supabase request', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.getClientRegistryRecord(''), /query is invalid/i);
  await assert.rejects(repository.getClientRegistryRecord(' client-1'), /query is invalid/i);
  await assert.rejects(repository.getClientRegistryRecord('x'.repeat(121)), /query is invalid/i);
  await assert.rejects(repository.getClientRegistryRecord('client-1\nother'), /query is invalid/i);
  assert.equal(called, false);
});
