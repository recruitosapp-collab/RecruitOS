import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors'], canEdit: true, canManageTeam: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false },
];
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
const baseWorkspace = () => ({
  clients: [{ id: 'client-1', name: 'Client One' }],
  requirements: [{ id: 'job-1', status: 'Open' }],
  candidates: [{ id: 'candidate-1', name: 'Candidate One' }],
  interviews: [],
  workspaceData: { Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [] },
});
function request(method = 'GET', workspace, headers = {}) {
  return new Request('https://recruitos.test/api/workspace', {
    method,
    headers: { Cookie: `recruitos_session=${token}`, ...(workspace ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: workspace ? JSON.stringify({ workspace }) : undefined,
  });
}

function consentRequest(candidateId, body, headers = {}) {
  return new Request(`https://recruitos.test/api/candidates/${encodeURIComponent(candidateId)}/consent`, {
    method: 'POST',
    headers: { Cookie: `recruitos_session=${token}`, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}
function harness({ actor = owner, workspace = baseWorkspace(), settings = {} } = {}) {
  const data = { users: [actor], roles, workspace, settings, 'audit-events': [], candidateConsentEvents: [] };
  const writes = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
    async writeCandidateConsentAndAudit(expectedWorkspace, nextWorkspace, events, consentEvent) {
      if (JSON.stringify(data.workspace) !== JSON.stringify(expectedWorkspace)) return { saved: false, reason: 'conflict' };
      data.workspace = structuredClone(nextWorkspace);
      data['audit-events'] = [...data['audit-events'], ...structuredClone(events)];
      data.candidateConsentEvents.push(structuredClone(consentEvent));
      writes.push({ key: 'candidate-consent-transaction', value: { workspace: nextWorkspace, events, consentEvent } });
      return { saved: true, reason: null, duplicate: false };
    },
  };
  const sessions = { async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { data, writes, stores, sessions };
}

test('GET returns workspace data filtered by role permissions and plan entitlements', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  const response = await handleWorkspaceRoute(request(), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body.workspace.clients, []);
  assert.deepEqual(body.workspace.candidates, [{ id: 'candidate-1', name: 'Candidate One' }]);
});

test('owner can initialize an empty workspace and records an audit event', async () => {
  const h = harness({ workspace: null });
  const input = baseWorkspace();
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 200);
  assert.deepEqual(h.data.workspace, input);
  assert.equal(h.data['audit-events'][0].action, 'initialized');
});

test('recruiter writes only permitted candidate fields and cannot overwrite client data', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  const input = baseWorkspace();
  input.clients = [{ id: 'client-2', name: 'Injected Client' }];
  input.candidates = [{ id: 'candidate-2', name: 'Updated Candidate' }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 200);
  assert.deepEqual(h.data.workspace.clients, [{ id: 'client-1', name: 'Client One' }]);
  assert.deepEqual(h.data.workspace.candidates, [{ id: 'candidate-2', name: 'Updated Candidate' }]);
});

test('enforces active job plan limits before saving workspace changes', async () => {
  const h = harness({ settings: { billing: { enforcementEnabled: true, planId: 'free' } } });
  const input = baseWorkspace();
  input.requirements = [
    { id: 'job-1', status: 'Open' },
    { id: 'job-2', status: 'Open' },
    { id: 'job-3', status: 'Open' },
    { id: 'job-4', status: 'Open' },
  ];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 409);
  assert.equal(h.data.workspace.requirements.length, 1);
});

test('rejects invalid invoice and collection changes using finance validation', async () => {
  const h = harness();
  const input = baseWorkspace();
  input.workspaceData.Invoices = [{ id: 'invoice-1', invoice: 'INV-1', amount: 0 }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /positive, valid total/i);
});

test('falls back to legacy API when tenant users are not yet migrated', async () => {
  const h = harness();
  h.stores.readStore = async (key) => key === 'users' ? null : h.data[key] ?? null;
  assert.equal(await handleWorkspaceRoute(request(), h), null);
});

test('rejects cross-origin workspace requests', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(request('GET', undefined, { Origin: 'https://attacker.example' }), h);
  assert.equal(response.status, 403);
});

test('rejects malformed candidate consent and retention dates before saving workspace', async () => {
  for (const [field, value] of [['retentionUntil', '2026-13-01'], ['retentionUntil', 'not-a-date']]) {
    const h = harness();
    const input = baseWorkspace();
    input.candidates[0][field] = value;
    const response = await handleWorkspaceRoute(request('PUT', input), h);
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /valid YYYY-MM-DD calendar date/i);
    assert.deepEqual(h.data.workspace, baseWorkspace());
    assert.equal(h.writes.length, 0);
  }
});

test('accepts valid leap-day retention date while keeping consent server-managed', async () => {
  const h = harness();
  const input = baseWorkspace();
  input.candidates[0].retentionUntil = '2028-02-29';
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.workspace.candidates[0].retentionUntil, '2028-02-29');
});


test('Worker captures candidate consent through the dedicated authenticated endpoint', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture',
    consentDate: '2026-11-25',
    method: 'Email',
    purposes: ['recruitment_and_job_matching', 'sharing_profile_with_prospective_employers'],
    noticeVersion: 'privacy-notice-v1',
    evidenceReference: 'DOC-1001',
  }), { ...h, now: () => Date.parse('2026-11-26T12:00:00.000Z') });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.candidate.consentStatus, 'Captured');
  assert.equal(body.candidate.consentCapturedBy, owner.id);
  assert.equal(body.candidate.consentCapturedAt, '2026-11-26T12:00:00.000Z');
  assert.equal(body.candidate.consentHistory.length, 1);
  assert.equal(h.data['audit-events'][0].action, 'consent_captured');
  assert.ok(h.data['audit-events'][0].changedFields.includes('consentHistory'));
  assert.equal(h.data.candidateConsentEvents.length, 1);
  assert.equal(h.data.candidateConsentEvents[0].action, 'captured');
  assert.equal(h.data.candidateConsentEvents[0].candidate_record_id, 'candidate-1');
  assert.equal(h.data.candidateConsentEvents[0].actor_id, owner.id);
  assert.equal(h.writes.filter((write) => write.key === 'candidate-consent-transaction').length, 1);
  assert.equal(h.writes.filter((write) => write.key === 'workspace' || write.key === 'audit-events').length, 0);
});

test('Worker denies candidate consent changes to read-only roles', async () => {
  const viewer = { ...owner, id: 'viewer-1', roleId: 'viewer', isOwner: false };
  const h = harness({ actor: viewer });
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-25', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }), h);
  assert.equal(response.status, 403);
  assert.equal(h.data.workspace.candidates[0].consentStatus, undefined);
  assert.equal(h.writes.length, 0);
});

test('Worker rejects invalid consent evidence before writing workspace state', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-02-30', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }), h);
  assert.equal(response.status, 400);
  assert.equal(h.data.workspace.candidates[0].consentStatus, undefined);
  assert.equal(h.writes.length, 0);
});

test('Worker records consent withdrawal with server actor and immutable history', async () => {
  const candidate = {
    id: 'candidate-1', name: 'Candidate One', consentStatus: 'Captured',
    consentDate: '2026-11-25', consentMethod: 'Email',
    consentPurposes: ['recruitment_and_job_matching'],
    consentNoticeVersion: 'privacy-notice-v1',
    consentCapturedBy: owner.id,
    consentCapturedAt: '2026-11-25T10:00:00.000Z',
    consentHistory: [{ id: 'capture-1', action: 'captured', actorId: owner.id }],
  };
  const h = harness({ workspace: {
    ...baseWorkspace(),
    candidates: [candidate],
    interviews: [{ id: 'interview-1', candidateId: 'candidate-1', status: 'Awaiting Feedback', outcome: '', followUpDate: '2026-11-28', history: [] }],
  } });
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'withdraw', reason: 'Candidate requested withdrawal',
  }), { ...h, now: () => Date.parse('2026-11-26T12:00:00.000Z') });
  assert.equal(response.status, 200);
  const saved = h.data.workspace.candidates[0];
  assert.equal(saved.consentStatus, 'Withdrawn');
  assert.equal(saved.consentWithdrawnBy, owner.id);
  assert.equal(saved.consentHistory.length, 2);
  assert.equal(saved.consentHistory[0].action, 'captured');
  assert.equal(saved.consentHistory[1].action, 'withdrawn');
  assert.equal(h.data.workspace.interviews[0].status, 'Cancelled');
  assert.equal(h.data.workspace.interviews[0].followUpDate, '');
  assert.equal(h.data.workspace.interviews[0].history.at(-1).action, 'cancelled_consent');
  assert.ok(h.data['audit-events'].some((event) => event.action === 'consent_withdrawn'));
  assert.ok(h.data['audit-events'].some((event) => event.action === 'cancelled_consent'));
  assert.equal(h.data.candidateConsentEvents.length, 1);
  assert.equal(h.data.candidateConsentEvents[0].action, 'withdrawn');
  assert.equal(h.data.candidateConsentEvents[0].reason, 'Candidate requested withdrawal');
  assert.equal(h.writes.filter((write) => write.key === 'candidate-consent-transaction').length, 1);
});

test('Worker generic workspace writes cannot forge or erase existing consent evidence', async () => {
  const candidate = {
    id: 'candidate-1', name: 'Candidate One', consentStatus: 'Captured',
    consentDate: '2026-11-25', consentMethod: 'Email',
    consentPurposes: ['recruitment_and_job_matching'],
    consentNoticeVersion: 'privacy-notice-v1',
    consentCapturedBy: owner.id,
    consentHistory: [{ id: 'capture-1', action: 'captured', actorId: owner.id }],
  };
  const h = harness({ workspace: { ...baseWorkspace(), candidates: [candidate] } });
  const input = baseWorkspace();
  input.candidates = [{ ...candidate, name: 'Updated Candidate' }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.workspace.candidates[0].name, 'Updated Candidate');
  assert.equal(h.data.workspace.candidates[0].consentStatus, 'Captured');
  assert.deepEqual(h.data.workspace.candidates[0].consentHistory, candidate.consentHistory);

  const forged = baseWorkspace();
  forged.candidates = [{ ...candidate, consentStatus: 'Withdrawn', consentHistory: [] }];
  const forgedResponse = await handleWorkspaceRoute(request('PUT', forged), h);
  assert.equal(forgedResponse.status, 400);
  assert.match((await forgedResponse.json()).error, /dedicated consent workflow/);
  assert.equal(h.data.workspace.candidates[0].consentStatus, 'Captured');
});

test('Worker rejects a new candidate with client-forged consent evidence', async () => {
  const h = harness();
  const input = baseWorkspace();
  input.candidates.push({ id: 'candidate-2', name: 'Injected Candidate', consentStatus: 'Captured', consentDate: '2026-11-25' });
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /only be captured or withdrawn through the consent workflow/);
  assert.equal(h.data.workspace.candidates.length, 1);
});

test('Worker fails closed when atomic candidate consent persistence is unavailable', async () => {
  const h = harness();
  delete h.stores.writeCandidateConsentAndAudit;
  const before = structuredClone(h.data.workspace);
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-25', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }), { ...h, now: () => Date.parse('2026-11-26T12:00:00.000Z') });
  assert.equal(response.status, 503);
  assert.deepEqual(h.data.workspace, before);
  assert.equal(h.data['audit-events'].length, 0);
  assert.equal(h.data.candidateConsentEvents.length, 0);
  assert.equal(h.writes.length, 0);
});

test('Worker returns a conflict without partially changing consent or audit state', async () => {
  const h = harness();
  h.stores.writeCandidateConsentAndAudit = async () => ({ saved: false, reason: 'conflict' });
  const before = structuredClone(h.data.workspace);
  const response = await handleWorkspaceRoute(consentRequest('candidate-1', {
    action: 'capture', consentDate: '2026-11-25', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }), { ...h, now: () => Date.parse('2026-11-26T12:00:00.000Z') });
  assert.equal(response.status, 409);
  assert.deepEqual(h.data.workspace, before);
  assert.equal(h.data['audit-events'].length, 0);
  assert.equal(h.data.candidateConsentEvents.length, 0);
  assert.equal(h.writes.length, 0);
});
