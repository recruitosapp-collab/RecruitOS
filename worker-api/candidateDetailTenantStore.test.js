import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';
const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
const eventId = '00000000-0000-4000-8000-000000000001';
const baseRow = {
  id: 'candidate-1', recordCode: 'CND-00001', role: 'Engineer', experience: '5 years',
  status: 'Sourced', source: 'Direct', recruiterId: null, vendorId: null, skills: ['Node.js'],
  consentStatus: 'Not captured', consentDate: null, needsReview: false,
  history: [{ eventId, action: 'created', changedFields: ['name'], occurredAt: '2026-11-28T10:00:00.000Z' }],
  createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
};
const pii = {
  name: 'A Candidate', email: 'candidate@example.test', phone: '+919876543210',
  location: 'Delhi', workHistory: ['Engineer at Example'], education: ['B.Tech'],
  consentWithdrawnAt: null, retentionUntil: null,
};
test('candidate detail adapter sends configured tenant, ID and explicit PII authorization', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { path: new URL(url).pathname, body: JSON.parse(init.body) };
      return Response.json({ projection_ready: true, total: 1, rows: [{ ...baseRow, ...pii }] });
    },
  });
  const result = await repository.getCandidateRegistryRecord('candidate-1', { includePii: true });
  assert.equal(captured.path, '/rest/v1/rpc/recruitos_get_candidate_registry_record');
  assert.deepEqual(captured.body, { p_tenant_id: config.tenantId, p_record_id: 'candidate-1', p_include_pii: true });
  assert.equal(result.record.name, 'A Candidate');
});
test('candidate detail adapter requests the non-PII projection by default', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = JSON.parse(init.body); return Response.json({ projection_ready: true, total: 1, rows: [baseRow] }); },
  });
  const result = await repository.getCandidateRegistryRecord('candidate-1');
  assert.equal(captured.p_include_pii, false);
  assert.equal(result.record.name, undefined);
});
test('candidate detail adapter preserves the explicit empty incomplete marker', async () => {
  const repository = createTenantStoreRepository({
    ...config, fetchImpl: async () => Response.json({ projection_ready: false, total: 0, rows: [] }),
  });
  assert.deepEqual(await repository.getCandidateRegistryRecord('candidate-1'), { projectionReady: false, record: null });
});
test('candidate detail adapter rejects invalid IDs/options before network access', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config, fetchImpl: async () => { called = true; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.getCandidateRegistryRecord(''), /query is invalid/i);
  await assert.rejects(repository.getCandidateRegistryRecord(' candidate-1'), /query is invalid/i);
  await assert.rejects(repository.getCandidateRegistryRecord('candidate-1\n'), /query is invalid/i);
  await assert.rejects(repository.getCandidateRegistryRecord('candidate-1', { includePii: 'true' }), /query is invalid/i);
  assert.equal(called, false);
});
test('candidate detail adapter rejects PII returned without the PII flag', async () => {
  const repository = createTenantStoreRepository({
    ...config, fetchImpl: async () => Response.json({ projection_ready: true, total: 1, rows: [{ ...baseRow, ...pii }] }),
  });
  await assert.rejects(repository.getCandidateRegistryRecord('candidate-1'), /authorized projection/i);
});
