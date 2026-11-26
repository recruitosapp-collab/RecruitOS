import test from 'node:test';
import assert from 'node:assert/strict';
import { createTenantStoreRepository } from './tenantStore.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';

function repository({ response = { saved: true, duplicate: false }, status = 200 } = {}) {
  const calls = [];
  const store = createTenantStoreRepository({
    supabaseUrl: 'https://recruitos-test.supabase.co',
    serviceRoleKey: 'test-service-role',
    tenantId,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return { ok: status >= 200 && status < 300, status, json: async () => response };
    },
  });
  return { store, calls };
}

const emptyArrays = {
  auditEvents: [],
  submissions: [],
  pipelineEvents: [],
  interviews: [],
  interviewEvents: [],
  placementRows: [],
  offerDocumentRows: [],
  offerDocumentEvents: [],
  guaranteeRows: [],
  guaranteeEvents: [],
  deletedPlacementIds: [],
};

test('placement adapter calls the tenant-bound atomic RPC with all projection arrays', async () => {
  const { store, calls } = repository();
  const result = await store.recordPlacementWorkflow({
    expectedWorkspace: null,
    workspace: { workspaceData: { Placements: [] }, interviews: [], candidates: [] },
    ...emptyArrays,
    placementRows: [{ placement_id: 'placement-1' }],
    offerDocumentRows: [{ placement_id: 'placement-1', document_id: 'doc-1' }],
    guaranteeRows: [{ placement_id: 'placement-1', guarantee_days: 90 }],
  });
  assert.deepEqual(result, { saved: true, reason: null, duplicate: false });
  assert.equal(calls.length, 1);
  assert.equal(new URL(calls[0].url).pathname, '/rest/v1/rpc/recruitos_record_placement_workflow');
  assert.equal(calls[0].init.headers.apikey, 'test-service-role');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.p_tenant_id, tenantId);
  assert.equal(body.p_placements[0].placement_id, 'placement-1');
  assert.equal(body.p_offer_documents[0].document_id, 'doc-1');
  assert.equal(body.p_guarantees[0].guarantee_days, 90);
  assert.deepEqual(body.p_interviews, []);
  assert.deepEqual(body.p_interview_events, []);
});

test('placement adapter includes interview and pipeline projections in the same RPC', async () => {
  const { store, calls } = repository();
  const interview = {
    id: 'interview-1',
    recordCode: 'INT-1',
    candidateId: 'candidate-1',
    date: '2026-11-27',
    time: '10:00',
    timeZone: 'Asia/Kolkata',
    durationMinutes: 60,
    status: 'Scheduled',
    startAtUtc: '2026-11-27T04:30:00.000Z',
    endAtUtc: '2026-11-27T05:30:00.000Z',
    createdAt: '2026-11-26T10:00:00.000Z',
    updatedAt: '2026-11-26T10:00:00.000Z',
    createdBy: 'owner-1',
    updatedBy: 'owner-1',
  };
  const event = {
    id: '00000000-0000-4000-8000-000000000001',
    interviewId: 'interview-1',
    recordCode: 'INT-1',
    candidateId: 'candidate-1',
    action: 'scheduled',
    actorId: 'owner-1',
    actorName: 'Owner',
    at: '2026-11-26T10:00:00.000Z',
    changes: ['status'],
    from: { status: '' },
    to: { status: 'Scheduled' },
  };
  await store.recordPlacementWorkflow({
    expectedWorkspace: {},
    workspace: { workspaceData: { Placements: [] }, interviews: [interview], candidates: [] },
    ...emptyArrays,
    interviews: [interview],
    interviewEvents: [event],
  });
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.p_interviews.length, 1);
  assert.equal(body.p_interview_events.length, 1);
});

test('placement adapter rejects an incomplete interview event batch before network access', async () => {
  const { store, calls } = repository();
  await assert.rejects(() => store.recordPlacementWorkflow({
    expectedWorkspace: {},
    workspace: { workspaceData: { Placements: [] } },
    ...emptyArrays,
    interviews: [{ id: 'interview-1' }],
    interviewEvents: [],
  }), /interview event payload is incomplete/);
  assert.equal(calls.length, 0);
});

test('placement adapter rejects malformed collection arguments before network access', async () => {
  const { store, calls } = repository();
  await assert.rejects(() => store.recordPlacementWorkflow({
    expectedWorkspace: {},
    workspace: { workspaceData: { Placements: [] } },
    ...emptyArrays,
    guaranteeRows: null,
  }), /payload is invalid/);
  assert.equal(calls.length, 0);
});

test('placement adapter fails closed when the RPC or migration is unavailable', async () => {
  const { store, calls } = repository({ status: 404, response: { message: 'private provider detail' } });
  await assert.rejects(() => store.recordPlacementWorkflow({
    expectedWorkspace: null,
    workspace: { workspaceData: { Placements: [] } },
    ...emptyArrays,
  }), /HTTP 404/);
  assert.equal(calls.length, 1);
});
