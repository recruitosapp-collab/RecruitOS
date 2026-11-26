import test from 'node:test';
import assert from 'node:assert/strict';
import { persistCandidateRegistryWorkspace } from './candidateRegistryPersistence.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const workspace = {
  candidates: [{ id: 'candidate-1' }],
  clients: [{ id: 'client-1' }],
  requirements: [{ id: 'requirement-1' }],
  workspaceData: { Agreements: [], Invoices: [], Collections: [] },
};

test('calls the tenant-scoped candidate registry RPC with an authenticated actor and exact snapshot', async () => {
  let call;
  const expectedWorkspace = { candidates: [] };
  const auditEvents = [{ id: 'event-1', entityType: 'Candidate', entityId: 'candidate-1' }];
  const result = await persistCandidateRegistryWorkspace({
    rpc: async (name, args) => { call = { name, args }; return { data: { ok: true, candidate_count: 1 } }; },
    tenantId: tenantId.toUpperCase(), actorId: 'user-1', expectedWorkspace, nextWorkspace: workspace, auditEvents,
  });
  assert.equal(call.name, 'recruitos_record_candidate_registry');
  assert.equal(call.args.p_tenant_id, tenantId);
  assert.equal(call.args.p_actor_id, 'user-1');
  assert.equal(call.args.p_expected_workspace, expectedWorkspace);
  assert.equal(call.args.p_next_workspace, workspace);
  assert.equal(call.args.p_audit_events, auditEvents);
  assert.equal(result.candidate_count, 1);
});

test('rejects missing tenant, actor and incomplete workspace before calling the RPC', async () => {
  let called = false;
  const rpc = async () => { called = true; return { data: { ok: true, candidate_count: 1 } }; };
  await assert.rejects(() => persistCandidateRegistryWorkspace({ rpc, tenantId: 'not-a-uuid', actorId: 'user-1', nextWorkspace: workspace }), { code: 'CANDIDATE_REGISTRY_TENANT_INVALID' });
  await assert.rejects(() => persistCandidateRegistryWorkspace({ rpc, tenantId, actorId: '', nextWorkspace: workspace }), { code: 'CANDIDATE_REGISTRY_ACTOR_INVALID' });
  await assert.rejects(() => persistCandidateRegistryWorkspace({ rpc, tenantId, actorId: 'user-1', nextWorkspace: { candidates: [] } }), { code: 'CANDIDATE_REGISTRY_SNAPSHOT_INVALID' });
  assert.equal(called, false);
});

test('maps database constraint failures to stable domain errors', async () => {
  await assert.rejects(() => persistCandidateRegistryWorkspace({
    rpc: async () => ({ error: { code: '23505' } }), tenantId, actorId: 'user-1', nextWorkspace: workspace,
  }), { code: '23505' });
  await assert.rejects(() => persistCandidateRegistryWorkspace({
    rpc: async () => { throw new Error('network'); }, tenantId, actorId: 'user-1', nextWorkspace: workspace,
  }), { code: 'CANDIDATE_REGISTRY_PERSISTENCE_UNAVAILABLE' });
});

test('rejects an RPC response that does not confirm the full candidate projection', async () => {
  await assert.rejects(() => persistCandidateRegistryWorkspace({
    rpc: async () => ({ data: { ok: true, candidate_count: 0 } }), tenantId, actorId: 'user-1', nextWorkspace: workspace,
  }), { code: 'CANDIDATE_REGISTRY_PERSISTENCE_INVALID' });
});
