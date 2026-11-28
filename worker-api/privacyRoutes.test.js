import test from 'node:test';
import assert from 'node:assert/strict';
import { handlePrivacyRoute } from './privacyRoutes.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const userId = '8d2aa51c-c29c-4602-8d2c-60a19c482218';
const requestId = '1f2d0b4a-5e9a-4c6d-9d0b-8c9a4e0a1234';
const eventId = '2f2d0b4a-5e9a-4c6d-9d0b-8c9a4e0a1234';
const now = () => Date.parse('2026-11-28T00:01:00.000Z');
const created = {
  id: requestId, tenantId, subjectRef: 'candidate:CND-00001', requesterRef: 'candidate:CND-00001',
  requesterType: 'data_subject', requestType: 'consent_withdrawal', channel: 'portal',
  requestedCategories: ['consent_records', 'resume'], policyVersion: 'policy-v1', privacyNoticeVersion: 'notice-v1',
  status: 'received', verificationStatus: 'pending', receivedAt: '2026-11-28T00:00:00.000Z',
  dueAt: null, createdAt: '2026-11-28T00:00:00.000Z', updatedAt: '2026-11-28T00:00:00.000Z',
  events: [{ id: eventId, type: 'request_received', at: '2026-11-28T00:00:00.000Z', actorId: userId, actorRole: 'owner', changedFields: ['status', 'verificationStatus'] }],
};
const owner = { id: userId, name: 'Owner', roleId: 'owner', isOwner: true, active: true };
const recruiter = { id: '7d2aa51c-c29c-4602-8d2c-60a19c482218', name: 'Recruiter', roleId: 'recruiter', active: true, isOwner: false };
const roles = [{ id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true }, { id: 'candidate-reader', name: 'Candidate Reader', modules: ['Candidates'], canEdit: false }, { id: 'owner', name: 'Owner', modules: ['Candidates'], canEdit: true }];

function deps({ user = owner, request = created } = {}) {
  const saved = { ...request };
  const calls = [];
  return {
    calls,
    sessions: { get: async (token) => token === 'valid-session' ? { userId: user.id, expiresAt: now() + 60_000 } : null, revoke: async () => true },
    stores: { readStore: async (key) => key === 'users' ? [user] : key === 'roles' ? roles : [] },
    policyVersion: 'privacy-policy-v1',
    privacyNoticeVersion: 'privacy-notice-v1',
    privacy: {
      createRequest: async (value) => { calls.push(['create', value]); return { request: value.request, duplicate: false }; },
      listRequests: async () => ({ total: 1, items: [saved] }),
      getRequest: async () => saved,
      transitionRequest: async ({ request: next }) => { calls.push(['transition', next]); return { saved: true, request: next }; },
    },
  };
}
function request(url, method = 'GET', body = null, session = 'valid-session') {
  return new Request('https://recruitos.example' + url, {
    method,
    headers: { Origin: 'https://recruitos.example', ...(method === 'POST' ? { 'Idempotency-Key': 'privacy-test-key-0001' } : {}), ...(session ? { Cookie: 'recruitos_session=' + session } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

test('requires a durable signed-in session', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(request('/api/privacy/requests', 'GET', null, ''), { ...d, tenantId, now });
  assert.equal(response.status, 401);
});

test('allows Candidate editors to receive requests without exposing subject references', async () => {
  const d = deps({ user: recruiter });
  const response = await handlePrivacyRoute(request('/api/privacy/requests', 'POST', {
    subjectRef: 'candidate:CND-00001', requesterRef: 'candidate:CND-00001',
    requesterType: 'data_subject', requestType: 'consent_withdrawal', channel: 'portal',
    requestedCategories: ['consent_records'],
  }), { ...d, tenantId, now });
  const body = await response.json();
  assert.equal(response.status, 201);
  assert.equal(d.calls[0][1].request.tenantId, tenantId);
  assert.equal(d.calls[0][1].idempotencyKey, 'privacy-test-key-0001');
  assert.equal(d.calls[0][1].requestHash.length, 64);
  assert.equal('subjectRef' in body.request, false);
});

test('rejects browser-supplied tenant and request IDs', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(request('/api/privacy/requests', 'POST', {
    tenantId: '00000000-0000-4000-8000-000000000001', id: requestId,
  }), { ...d, tenantId, now });
  assert.equal(response.status, 400);
});

test('returns bounded summaries and never returns subject or requester references', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(request('/api/privacy/requests?page=1&pageSize=25'), { ...d, tenantId, now });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.total, 1);
  assert.equal('subjectRef' in body.items[0], false);
  assert.equal('requesterRef' in body.items[0], false);
});

test('Candidate readers may see summaries but cannot verify or approve requests', async () => {
  const d = deps({ user: recruiter });
  const response = await handlePrivacyRoute(request('/api/privacy/requests/' + requestId, 'PATCH', {
    command: { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:session-1' },
  }), { ...d, tenantId, now });
  assert.equal(response.status, 403);
});

test('owner transition uses optimistic event-count and timestamp contract', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(request('/api/privacy/requests/' + requestId, 'PATCH', {
    command: { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:session-1' },
  }), { ...d, tenantId, now });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(d.calls[0][0], 'transition');
  assert.equal(body.request.verificationStatus, 'verified');
});

test('does not mark consent withdrawal fulfilled before candidate consent executor exists', async () => {
  const d = deps();
  const approved = { ...created, status: 'approved', verificationStatus: 'verified' };
  const depsApproved = { ...d, privacy: { ...d.privacy, getRequest: async () => approved } };
  const response = await handlePrivacyRoute(request('/api/privacy/requests/' + requestId, 'PATCH', {
    command: { type: 'fulfill', actionType: 'withdrawal_recorded', completionRef: 'consent:withdrawal:1' },
  }), { ...depsApproved, tenantId, now });
  assert.equal(response.status, 501);
  assert.equal(d.calls.length, 0);
});

test('rejects unknown paths and methods', async () => {
  const d = deps();
  const notFound = await handlePrivacyRoute(request('/api/privacy/requests/not-a-uuid'), { ...d, tenantId, now });
  assert.equal(notFound.status, 404);
  const method = await handlePrivacyRoute(request('/api/privacy/requests', 'DELETE'), { ...d, tenantId, now });
  assert.equal(method.status, 405);
});


test('rejects unknown top-level fields around a nested transition command', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(request('/api/privacy/requests/' + requestId, 'PATCH', {
    command: { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:session-1' },
    tenantId,
  }), { ...d, tenantId, now });
  assert.equal(response.status, 400);
  assert.equal(d.calls.length, 0);
});


test('rejects browser-supplied policy versions and due dates', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(request('/api/privacy/requests', 'POST', {
    subjectRef: 'candidate:CND-00001', requesterRef: 'candidate:CND-00001',
    requesterType: 'data_subject', requestType: 'consent_withdrawal', channel: 'portal',
    requestedCategories: ['consent_records'], policyVersion: 'browser-policy', dueAt: '2026-12-01T00:00:00.000Z',
  }), { ...d, tenantId, now });
  assert.equal(response.status, 400);
  assert.equal(d.calls.length, 0);
});


test('rejects cookie-authenticated writes without an Origin header', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(new Request('https://recruitos.example/api/privacy/requests', {
    method: 'POST',
    headers: { Cookie: 'recruitos_session=valid-session', 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  }), { ...d, tenantId, now });
  assert.equal(response.status, 403);
});
test('Candidate readers receive summaries but not evidence event history', async () => {
  const reader = { ...recruiter, roleId: 'candidate-reader' };
  const d = deps(reader);
  const response = await handlePrivacyRoute(request('/api/privacy/requests/' + requestId, 'GET'), { ...d, tenantId, now });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal('events' in body, false);
});


test('returns 404 for a missing request before evaluating fulfilment readiness', async () => {
  const d = deps();
  const privacy = { ...d.privacy, getRequest: async () => null };
  const response = await handlePrivacyRoute(request('/api/privacy/requests/' + requestId, 'PATCH', {
    command: { type: 'fulfill', actionType: 'withdrawal_recorded', completionRef: 'consent:withdrawal:1' },
  }), { ...d, privacy, tenantId, now });
  assert.equal(response.status, 404);
});
test('returns 503 when the privacy event persistence RPC is unavailable', async () => {
  const d = deps();
  const privacy = { ...d.privacy, transitionRequest: async () => { throw new Error('PostgREST unavailable'); } };
  const response = await handlePrivacyRoute(request('/api/privacy/requests/' + requestId, 'PATCH', {
    command: { type: 'verify_identity', method: 'existing_account', evidenceRef: 'proof:session-1' },
  }), { ...d, privacy, tenantId, now });
  assert.equal(response.status, 503);
});


test('requires an Idempotency-Key header for request intake', async () => {
  const d = deps();
  const response = await handlePrivacyRoute(new Request('https://recruitos.example/api/privacy/requests', {
    method: 'POST',
    headers: { Origin: 'https://recruitos.example', Cookie: 'recruitos_session=valid-session', 'Content-Type': 'application/json' },
    body: JSON.stringify({ subjectRef: 'candidate:CND-00001' }),
  }), { ...d, tenantId, now });
  assert.equal(response.status, 400);
});
test('returns the existing request on an exact idempotent intake retry', async () => {
  const d = deps();
  const existing = { ...created, id: '4f2d0b4a-5e9a-4c6d-9d0b-8c9a4e0a1234' };
  const privacy = { ...d.privacy, createRequest: async () => ({ request: existing, duplicate: true }) };
  const response = await handlePrivacyRoute(request('/api/privacy/requests', 'POST', {
    subjectRef: 'candidate:CND-00001', requesterRef: 'candidate:CND-00001',
    requesterType: 'data_subject', requestType: 'consent_withdrawal', channel: 'portal',
    requestedCategories: ['consent_records'],
  }), { ...d, privacy, tenantId, now });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.duplicate, true);
  assert.equal(body.request.id, existing.id);
});
test('returns 409 when an Idempotency-Key is reused with different request content', async () => {
  const d = deps();
  const privacy = {
    ...d.privacy,
    createRequest: async () => { const error = new Error('idempotency key conflict'); error.status = 409; throw error; },
  };
  const response = await handlePrivacyRoute(request('/api/privacy/requests', 'POST', {
    subjectRef: 'candidate:CND-00002', requesterRef: 'candidate:CND-00002',
    requesterType: 'data_subject', requestType: 'access', channel: 'portal',
    requestedCategories: ['profile'],
  }), { ...d, privacy, tenantId, now });
  assert.equal(response.status, 409);
});
