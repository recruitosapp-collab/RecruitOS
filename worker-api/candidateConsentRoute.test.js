import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const token = 'consent-route-test-token';
const owner = { id: 'owner-1', name: 'Workspace Owner', roleId: 'owner', active: true, isOwner: true };
const viewer = { id: 'viewer-1', name: 'Workspace Viewer', roleId: 'viewer', active: true, isOwner: false };
const roles = [
  { id: 'owner', modules: ['Candidates', 'Interviews'], canEdit: true },
  { id: 'viewer', modules: ['Candidates', 'Interviews'], canEdit: false },
];
const capturedCandidate = () => ({
  id: 'candidate-1', name: 'Candidate One', consentStatus: 'Not captured', consentDate: '',
});
const baseWorkspace = () => ({
  clients: [], requirements: [], candidates: [capturedCandidate()], interviews: [], workspaceData: {},
});
function harness({ actor = owner, workspace = baseWorkspace(), settings = {}, adapter = true } = {}) {
  const data = { users: [actor], roles, workspace, settings, 'audit-events': [] };
  const writes = [];
  const sessions = {
    get: async (value) => value === token ? { userId: actor.id, expiresAt: Date.now() + 60_000 } : null,
    revoke: async () => {},
  };
  const stores = {
    readStore: async (key) => structuredClone(data[key] ?? null),
    writeStore: async (key, value) => { data[key] = structuredClone(value); writes.push(key); },
  };
  if (adapter) stores.writeCandidateConsentAndAudit = async (expected, next, events, consentEvent) => {
    if (JSON.stringify(data.workspace) !== JSON.stringify(expected)) return { saved: false, reason: 'conflict' };
    data.workspace = structuredClone(next);
    data['audit-events'] = [...data['audit-events'], ...structuredClone(events)];
    writes.push('atomic-consent');
    return { saved: true, duplicate: false, eventId: consentEvent.event_id };
  };
  return { data, writes, sessions, stores };
}
function consentRequest(candidateId, body, headers = {}, method = 'POST') {
  return new Request('https://recruitos.test/api/candidates/' + encodeURIComponent(candidateId) + '/consent', {
    method,
    headers: { Cookie: 'recruitos_session=' + token, 'Content-Type': 'application/json', ...headers },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  });
}

test('Worker captures consent atomically with server actor, timestamp and audit event', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-27', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1', evidenceReference: 'DOC-1001',
  }), { ...h, now: () => Date.parse('2026-11-28T00:00:00.000Z') });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.candidate.consentStatus, 'Captured');
  assert.equal(body.candidate.consentCapturedBy, owner.id);
  assert.equal(body.candidate.consentHistory.length, 1);
  assert.equal(h.data['audit-events'][0].action, 'consent_captured');
  assert.deepEqual(h.writes, ['atomic-consent']);
});

test('Worker rejects consent writes for read-only roles before persistence', async () => {
  const h = harness({ actor: viewer });
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-27', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }), h);
  assert.equal(response.status, 403);
  assert.equal(h.writes.length, 0);
});

test('Worker rejects invalid consent dates and client-supplied actor metadata', async () => {
  for (const body of [
    { action: 'capture', consentDate: '2026-02-30', method: 'Email', purposes: ['recruitment_and_job_matching'], noticeVersion: 'v1' },
    { action: 'capture', consentDate: '2026-11-27', method: 'Email', purposes: ['recruitment_and_job_matching'], noticeVersion: 'v1', actorId: 'forged' },
  ]) {
    const h = harness();
    const response = await handleWorkspaceRoute(consentRequest('candidate-1', body), { ...h, now: () => Date.parse('2026-11-28T00:00:00.000Z') });
    assert.equal(response.status, 400);
    assert.equal(h.writes.length, 0);
  }
});

test('Worker withdrawal records immutable evidence and cancels only active interviews', async () => {
  const candidate = {
    ...capturedCandidate(), consentStatus: 'Captured', consentDate: '2026-11-27',
    consentMethod: 'Email', consentPurposes: ['recruitment_and_job_matching'],
    consentNoticeVersion: 'privacy-notice-v1', consentCapturedAt: '2026-11-27T10:00:00.000Z',
    consentCapturedBy: owner.id,
    consentHistory: [{
      id: '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b781', action: 'captured', at: '2026-11-27T10:00:00.000Z',
      actorId: owner.id, consentDate: '2026-11-27', method: 'Email',
      purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
    }],
  };
  const workspace = {
    ...baseWorkspace(), candidates: [candidate],
    interviews: [
      { id: 'interview-active', candidateId: 'candidate-1', status: 'Scheduled', outcome: 'Selected', followUpDate: '2026-11-29', history: [] },
      { id: 'interview-complete', candidateId: 'candidate-1', status: 'Completed', outcome: 'Selected', history: [] },
    ],
  };
  const h = harness({ workspace });
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'withdraw', reason: 'Candidate requested withdrawal',
  }), { ...h, now: () => Date.parse('2026-11-28T00:00:00.000Z') });
  assert.equal(response.status, 200);
  assert.equal(h.data.workspace.candidates[0].consentStatus, 'Withdrawn');
  assert.equal(h.data.workspace.candidates[0].consentHistory.length, 2);
  assert.equal(h.data.workspace.interviews[0].status, 'Cancelled');
  assert.equal(h.data.workspace.interviews[1].status, 'Completed');
  assert.ok(h.data['audit-events'].some((event) => event.action === 'consent_withdrawn'));
  assert.ok(h.data['audit-events'].some((event) => event.action === 'cancelled_consent'));
});

test('Worker fails closed when atomic consent persistence is absent or conflicts', async () => {
  const unavailable = harness({ adapter: false });
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-27', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }), unavailable);
  assert.equal(response.status, 503);
  assert.equal(unavailable.writes.length, 0);

  const conflict = harness();
  conflict.stores.writeCandidateConsentAndAudit = async () => ({ saved: false, reason: 'conflict' });
  const conflictResponse = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-27', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }), conflict);
  assert.equal(conflictResponse.status, 409);
  assert.equal(conflict.writes.length, 0);
});

test('Worker rejects unsupported consent route methods and cross-origin requests', async () => {
  const h = harness();
  const wrongMethod = await handleWorkspaceRoute(consentRequest('candidate-1', {}, {}, 'GET'), h);
  assert.equal(wrongMethod.status, 405);
  const crossOrigin = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-27', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }, { Origin: 'https://attacker.example' }), h);
  assert.equal(crossOrigin.status, 403);
});
