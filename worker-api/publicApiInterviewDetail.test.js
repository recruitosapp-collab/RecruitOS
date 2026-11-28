import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePublicApiRoute } from './publicApiRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const keyId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ownerId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const bearer = 'Bearer ros_live_' + keyId + '_' + 'a'.repeat(43);
const eventId = '00000000-0000-4000-8000-000000000001';

const interview = {
  id: 'interview-1', recordCode: 'INT-00001', candidateId: 'candidate-1', candidateCode: 'CND-00001',
  requirementId: 'requirement-1', clientId: 'client-1', client: 'Example Client',
  role: 'Software Engineer', round: 'Technical Round 1', date: '2026-11-29', time: '10:30',
  timeZone: 'Asia/Kolkata', durationMinutes: 60, startAtUtc: '2026-11-29T05:00:00.000Z',
  endAtUtc: '2026-11-29T06:00:00.000Z', type: 'Video', interviewer: 'Hiring Manager',
  meetingLink: 'https://meet.example.test/interview', status: 'Scheduled', outcome: '',
  feedback: '', followUpDate: null, cancelReason: '', history: [{
    eventId, action: 'scheduled', changedFields: ['candidateId', 'date', 'time', 'status'],
    occurredAt: '2026-11-28T10:00:00.000Z',
  }], createdAt: '2026-11-28T10:00:00.000Z', updatedAt: '2026-11-28T10:00:00.000Z',
};
const compatibilityInterview = {
  ...interview,
  candidate: 'A Candidate',
  history: [{
    id: eventId, action: 'scheduled', changes: ['candidateId', 'date', 'time', 'status'],
    from: {}, to: { candidateId: 'candidate-1' }, actorId: ownerId, actorName: 'Private Actor',
    at: '2026-11-28T10:00:00.000Z', reason: 'private scheduling reason',
  }],
};

function makeContext({
  scopes = ['interviews:read'],
  modules = ['Interviews', 'Candidates'],
  detailRecord = interview,
  incomplete = false,
  failDetail = false,
  listRows = null,
  workspace = { interviews: [compatibilityInterview] },
} = {}) {
  const calls = {};
  const stores = {
    readStore: async (key) => {
      if (key === 'roles') return [{
        id: 'owner', active: true, modules,
      }];
      if (key === 'settings') return {};
      if (key === 'workspace') {
        calls.workspaceRead = true;
        return workspace;
      }
      return null;
    },
    getInterviewRegistryRecord: async (id, options) => {
      calls.detail = { id, options };
      if (failDetail) throw new Error('private database details');
      return incomplete
        ? { projectionReady: false, record: null }
        : { projectionReady: true, record: detailRecord };
    },
    listInterviewRegistry: async (query) => ({
      rows: listRows || [{ ...interview, candidate: 'A Candidate' }],
      total: (listRows || [interview]).length,
      page: query.page,
      pageSize: query.pageSize,
      projectionReady: true,
      source: 'relational',
    }),
  };
  const repository = {
    authenticateCredential: async () => ({
      tenant_id: tenantId,
      key_id: keyId,
      scopes,
      role_id: 'owner',
      rate_limit_per_minute: 60,
      environment: 'production',
    }),
    consumeRateLimit: async () => ({ allowed: true, remaining: 59, retry_after_seconds: 60 }),
  };
  return {
    repository,
    tenantId,
    runtimeTenantId: tenantId,
    createStoresForTenant: () => stores,
    isPreview: false,
    env: {},
    cryptoImpl: globalThis.crypto,
    now: () => Date.now(),
    calls,
  };
}

test('interview detail uses the normalized tenant RPC and omits candidate name without PII scope', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/interviews/interview-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data.id, 'interview-1');
  assert.equal(body.data.candidate, undefined);
  assert.equal(body.data.history[0].eventId, eventId);
  assert.equal(body.data.history[0].actorName, undefined);
  assert.equal(context.calls.detail.id, 'interview-1');
  assert.deepEqual(context.calls.detail.options, { includeCandidatePii: false });
  assert.equal(context.calls.workspaceRead, undefined);
});

test('interview detail includes candidate name only with candidates:pii:read', async () => {
  const context = makeContext({
    scopes: ['interviews:read', 'candidates:read', 'candidates:pii:read'],
    detailRecord: { ...interview, candidate: 'A Candidate' },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/interviews/interview-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.candidate, 'A Candidate');
  assert.deepEqual(context.calls.detail.options, { includeCandidatePii: true });
});

test('interview list candidate name is also hidden without candidates:pii:read', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/interviews', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.data[0].candidate, undefined);
  assert.equal(body.data[0].candidateId, 'candidate-1');
});

test('interview compatibility fallback sanitizes history and applies the same PII gate', async () => {
  const context = makeContext({ incomplete: true });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/interviews/interview-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  const data = (await response.json()).data;
  assert.equal(data.candidate, undefined);
  assert.deepEqual(data.history[0], {
    eventId,
    action: 'scheduled',
    changedFields: ['candidateId', 'date', 'time', 'status'],
    occurredAt: '2026-11-28T10:00:00.000Z',
  });
  assert.equal(context.calls.workspaceRead, true);
});

test('interview detail registry errors fail closed without compatibility fallback', async () => {
  const context = makeContext({ failDetail: true });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/interviews/interview-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, 'REGISTRY_UNAVAILABLE');
  assert.equal(context.calls.workspaceRead, undefined);
});

test('interview detail rejects path separators and invalid identifiers before registry access', async () => {
  const context = makeContext();
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/interviews/%2Fprivate', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 400);
  assert.equal(context.calls.detail, undefined);
});


test('candidate name also requires the current workspace Candidates module permission', async () => {
  const context = makeContext({
    scopes: ['interviews:read', 'candidates:read', 'candidates:pii:read'],
    modules: ['Interviews'],
    detailRecord: { ...interview, candidate: 'A Candidate' },
  });
  const response = await handlePublicApiRoute(new Request('https://api.recruitos.test/api/v1/interviews/interview-1', {
    headers: { Authorization: bearer },
  }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.candidate, undefined);
  assert.deepEqual(context.calls.detail.options, { includeCandidatePii: false });
});
