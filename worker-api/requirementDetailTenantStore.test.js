import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};

const row = {
  id: 'req-1', recordCode: 'REQ-001', title: 'SDR', clientId: 'client-1', client: 'Acme',
  agreementId: null, agreementVersion: null, agreementName: '', status: 'Open', priority: 'High',
  location: 'Delhi', openings: 1, skills: ['SaaS'], minExperience: 1, maxExperience: 3,
  salaryMinMinor: '50000000', salaryMaxMinor: '80000000', currency: 'INR', billingTerms: '',
  tatDays: 30, dueDate: null, description: 'Sales role', recruiterId: null, accountManagerId: null,
  candidateSubmissionCount: 0, interviewCount: 0, history: [],
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z',
};

test('requirement detail adapter sends only the configured tenant and requested record ID', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { path: new URL(url).pathname, body: JSON.parse(init.body) };
      return Response.json({ projection_ready: true, total: 1, rows: [row] });
    },
  });
  const result = await repository.getRequirementRegistryRecord('req-1');
  assert.equal(captured.path, '/rest/v1/rpc/recruitos_get_requirement_registry_record');
  assert.deepEqual(captured.body, { p_tenant_id: config.tenantId, p_record_id: 'req-1' });
  assert.equal(result.record.id, 'req-1');
});

test('requirement detail adapter preserves the explicit empty incomplete marker', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ projection_ready: false, total: 0, rows: [] }),
  });
  assert.deepEqual(await repository.getRequirementRegistryRecord('req-1'), { projectionReady: false, record: null });
});

test('requirement detail adapter rejects invalid IDs before network access', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.getRequirementRegistryRecord('../req-1'), /query is invalid/i);
  await assert.rejects(repository.getRequirementRegistryRecord(' req-1'), /query is invalid/i);
  await assert.rejects(repository.getRequirementRegistryRecord('req-1\n'), /query is invalid/i);
  assert.equal(called, false);
});

test('requirement detail adapter rejects malformed RPC envelopes', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ projection_ready: true, total: 1, rows: [] }),
  });
  await assert.rejects(repository.getRequirementRegistryRecord('req-1'), /invalid record count/i);
});
