import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
const baseRow = {
  id: 'interview-1', recordCode: 'INT-00001', candidateId: 'candidate-1', candidateCode: 'CND-00001',
  requirementId: null, clientId: null, client: '', role: 'Engineer', round: 'Technical',
  date: '2026-11-29', time: '10:30', timeZone: 'Asia/Kolkata', durationMinutes: 60,
  startAtUtc: '2026-11-29T05:00:00.000Z', endAtUtc: '2026-11-29T06:00:00.000Z',
  type: 'Video', interviewer: 'Hiring Manager', meetingLink: '', status: 'Scheduled', outcome: '',
  feedback: '', followUpDate: null, cancelReason: '', history: [],
  createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
};

test('interview detail adapter sends the immutable configured tenant and omits candidate PII by default', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init };
      return Response.json({ projection_ready: true, total: 1, rows: [baseRow] });
    },
  });
  const result = await repository.getInterviewRegistryRecord('interview-1');
  assert.equal(result.record.id, 'interview-1');
  assert.equal(result.record.candidate, undefined);
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_get_interview_registry_record');
  assert.deepEqual(JSON.parse(captured.init.body), {
    p_tenant_id: config.tenantId,
    p_record_id: 'interview-1',
    p_include_candidate_pii: false,
  });
});

test('interview detail adapter requests candidate name only when explicitly authorized by its caller', async () => {
  let body;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (_url, init) => {
      body = JSON.parse(init.body);
      return Response.json({ projection_ready: true, total: 1, rows: [{ ...baseRow, candidate: 'A Candidate' }] });
    },
  });
  const result = await repository.getInterviewRegistryRecord('interview-1', { includeCandidatePii: true });
  assert.equal(body.p_include_candidate_pii, true);
  assert.equal(result.record.candidate, 'A Candidate');
});

test('interview detail adapter rejects invalid IDs and unknown options before network access', async () => {
  let called = false;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => { called = true; return Response.json({ projection_ready: true, total: 0, rows: [] }); },
  });
  await assert.rejects(repository.getInterviewRegistryRecord(' bad '), /detail query is invalid/);
  await assert.rejects(repository.getInterviewRegistryRecord('interview/1'), /detail query is invalid/);
  await assert.rejects(repository.getInterviewRegistryRecord('interview\\\\1'), /detail query is invalid/);
  await assert.rejects(repository.getInterviewRegistryRecord('interview-1', { tenantId: 'other' }), /detail query is invalid/);
  await assert.rejects(repository.getInterviewRegistryRecord('interview-1', { includeCandidatePii: 'yes' }), /detail query is invalid/);
  assert.equal(called, false);
});

test('interview detail adapter fails closed when candidate PII appears in a non-PII RPC response', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => Response.json({ projection_ready: true, total: 1, rows: [{ ...baseRow, candidate: 'A Candidate' }] }),
  });
  await assert.rejects(repository.getInterviewRegistryRecord('interview-1'), /authorized projection/);
});

test('interview detail adapter does not leak upstream body or service key on RPC failure', async () => {
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async () => new Response('private SQL details', { status: 500 }),
  });
  await assert.rejects(repository.getInterviewRegistryRecord('interview-1'), (error) => {
    assert.match(error.message, /HTTP 500/);
    assert.equal(error.message.includes(config.serviceRoleKey), false);
    assert.equal(error.message.includes('private SQL details'), false);
    return true;
  });
});
