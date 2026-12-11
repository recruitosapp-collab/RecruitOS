import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const base = {
  auditEvents: [], submissions: [], pipelineEvents: [], interviews: [], interviewEvents: [],
  placementRows: [], offerDocumentRows: [], offerDocumentEvents: [], guaranteeRows: [],
  guaranteeEvents: [], deletedPlacementIds: [],
};
const incentiveRows = [{
  incentive_id: 'inc-1', reference_number: 'INC-2026-000001', recruiter_record_id: 'recruiter-1',
  placement_id: 'placement-1', candidate_record_id: 'candidate-1', amount_minor: 75000,
  currency: 'INR', due_date: '2026-12-01', note: 'Joining', status: 'Draft',
  created_at: '2026-11-26T12:00:00.000Z', created_by: 'owner-1', created_by_name: 'Owner',
  updated_at: '2026-11-26T12:00:00.000Z', updated_by: 'owner-1', updated_by_name: 'Owner',
  paid_at: null, version: 1, snapshot: { id: 'inc-1', status: 'Draft' },
}];
const incentiveEvents = [{
  event_id: '00000000-0000-4000-8000-000000000001', incentive_id: 'inc-1',
  recruiter_record_id: 'recruiter-1', action: 'created', from_status: null,
  to_status: 'Draft', actor_id: 'owner-1', actor_name: 'Owner',
  occurred_at: '2026-11-26T12:00:00.000Z', note: '',
}];

function setup({ status = 200, result = { saved: true, duplicate: false } } = {}) {
  const calls = [];
  const store = createTenantStoreRepository({
    supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
    serviceRoleKey: 'test-service-role',
    tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return { ok: status >= 200 && status < 300, status, json: async () => result };
    },
  });
  return { store, calls };
}

test('Worker adapter sends recruiter incentive rows and events through the shared placement transaction', async () => {
  const { store, calls } = setup();
  const result = await store.recordPlacementWorkflow({
    expectedWorkspace: { workspaceData: { Placements: [] } },
    workspace: { workspaceData: { Placements: [], Recruiters: [] } },
    ...base,
    incentiveRows,
    incentiveEvents,
  });
  assert.deepEqual(result, { saved: true, reason: null, duplicate: false });
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).pathname, '/rest/v1/rpc/recruitos_record_placement_workflow');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.p_tenant_id, tenantId);
  assert.deepEqual(body.p_recruiter_incentives, incentiveRows);
  assert.deepEqual(body.p_recruiter_incentive_events, incentiveEvents);
  assert.deepEqual(body.p_placements, []);
});

test('Worker adapter rejects an incomplete incentive event batch before network access', async () => {
  const { store, calls } = setup();
  await assert.rejects(() => store.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: { workspaceData: { Placements: [] } },
    ...base, incentiveRows, incentiveEvents: [],
  }), /incentive event payload is incomplete/);
  assert.equal(calls.length, 0);
});

test('Worker adapter fails closed when the incentive ledger RPC migration is missing', async () => {
  const { store, calls } = setup({ status: 404, result: { message: 'private database detail' } });
  await assert.rejects(() => store.recordPlacementWorkflow({
    expectedWorkspace: {}, workspace: { workspaceData: { Placements: [], Recruiters: [] } },
    ...base, incentiveRows, incentiveEvents,
  }), /HTTP 404/);
  assert.equal(calls.length, 1);
});
