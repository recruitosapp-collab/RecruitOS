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
  id: 'candidate-1', recordCode: 'CND-0001', name: 'Candidate One', role: 'Engineer',
  email: 'candidate@example.test', phone: '+919876543210', location: 'Delhi',
  source: 'Direct', status: 'Sourced', submissions: [],
  consentStatus: 'Not captured', consentDate: '',
});
const activeInterview = () => ({
  id: 'interview-active', recordCode: 'INT-0001', candidateId: 'candidate-1', candidate: 'Candidate One',
  requirementId: 'requirement-1', clientId: 'client-1', client: 'Northstar', role: 'Engineer',
  round: 'Round 1', date: '2026-11-27', time: '10:30', timeZone: 'Asia/Kolkata',
  durationMinutes: 60, type: 'Video', interviewer: 'Hiring Manager',
  meetingLink: 'https://meet.example.test/room/1', status: 'Scheduled', outcome: '',
  feedback: '', followUpDate: '', startAtUtc: '2026-11-27T05:00:00.000Z', endAtUtc: '2026-11-27T06:00:00.000Z',
  createdAt: '2026-11-26T08:00:00.000Z', createdBy: owner.id,
  updatedAt: '2026-11-27T08:00:00.000Z', updatedBy: owner.id, history: [],
});
const baseWorkspace = () => ({
  clients: [{ id: 'client-1', company: 'Northstar' }],
  requirements: [{ id: 'requirement-1', clientId: 'client-1', client: 'Northstar', role: 'Engineer' }],
  candidates: [capturedCandidate()], interviews: [], workspaceData: { Recruiters: [], Vendors: [] },
});
function harness({ actor = owner, workspace = baseWorkspace(), settings = {}, adapter = true } = {}) {
  const data = { users: [actor], roles, workspace, settings, 'audit-events': [] };
  const writes = [];
  const sessions = {
    get: async (value) => value === token ? { userId: actor.id, expiresAt: Date.now() + 60_000 } : null,
    revoke: async () => {},
  };
  let lastConsentWrite = null;
  const stores = {
    readStore: async (key) => structuredClone(data[key] ?? null),
    writeStore: async (key, value) => { data[key] = structuredClone(value); writes.push(key); },
    listCandidateRegistry: async () => ({ projectionReady: true, rows: [] }),
  };
  if (adapter) stores.writeCandidateConsentAndAudit = async (payload) => {
    if (JSON.stringify(data.workspace) !== JSON.stringify(payload.expectedWorkspace)) return { saved: false, reason: 'conflict' };
    data.workspace = structuredClone(payload.workspace);
    data['audit-events'] = [
      ...data['audit-events'],
      ...structuredClone(payload.auditEvents),
      ...structuredClone(payload.interviewAuditEvents),
    ];
    lastConsentWrite = structuredClone(payload);
    writes.push('atomic-consent');
    return { saved: true, duplicate: false, eventId: payload.consentEvent.event_id };
  };
  return { data, writes, sessions, stores, get lastConsentWrite() { return lastConsentWrite; } };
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
  assert.equal(h.lastConsentWrite.candidateEvents.length, 1);
  assert.equal(h.lastConsentWrite.interviews.length, 0);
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
    consentNoticeVersion: 'privacy-notice-v1', consentEvidenceReference: '', consentCapturedAt: '2026-11-27T10:00:00.000Z',
    consentCapturedBy: owner.id, consentWithdrawnAt: '',
    consentHistory: [{
      id: '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b781', action: 'captured', at: '2026-11-27T10:00:00.000Z',
      actorId: owner.id, consentDate: '2026-11-27', method: 'Email',
      purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
    }],
  };
  candidate.submissions = [{ id: 'SUB-1', requirementId: 'requirement-1', stage: 'Interview', notes: 'Submitted' }];
  const workspace = {
    ...baseWorkspace(), candidates: [candidate],
    interviews: [activeInterview(), { ...activeInterview(), id: 'interview-complete', recordCode: 'INT-0002', status: 'Completed' }],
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
  assert.equal(h.data.workspace.candidates[0].submissions[0].stage, 'Withdrawn');
  assert.ok(h.data['audit-events'].some((event) => event.action === 'consent_withdrawn'));
  assert.equal(h.lastConsentWrite.pipelineEvents.length, 1);
  assert.equal(h.lastConsentWrite.interviewEvents.length, 1);
  assert.equal(h.lastConsentWrite.interviews[0].status, 'Cancelled');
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
