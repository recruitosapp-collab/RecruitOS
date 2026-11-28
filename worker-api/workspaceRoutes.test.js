import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors'], canEdit: true, canManageTeam: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false },
  { id: 'placement-manager', name: 'Placement Manager', modules: ['Placements'], canEdit: true, canManageTeam: false },
  { id: 'interview-coordinator', name: 'Interview Coordinator', modules: ['Interviews'], canEdit: true, canManageTeam: false },
];
const token = 'session-token-abcdefghijklmnopqrstuvwxyz';
function withCapturedConsent(candidate, eventId = '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b781') {
  return {
    ...candidate,
    consentStatus: 'Captured',
    consentDate: '2026-11-20',
      consentMethod: 'Email',
      consentPurposes: ['recruitment_and_job_matching'],
      consentNoticeVersion: 'privacy-notice-v1',
      consentEvidenceReference: '',
        consentCapturedAt: '2026-11-20T09:00:00.000Z',
    consentCapturedBy: owner.id,
    consentHistory: [{
      id: eventId, action: 'captured', at: '2026-11-20T09:00:00.000Z', actorId: owner.id,
      consentDate: '2026-11-20', method: 'Email',
      purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
    }],
  };
}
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
function harness({ actor = owner, workspace = baseWorkspace(), settings = {} } = {}) {
  const data = { users: [actor], roles, workspace, settings, 'audit-events': [] };
  const writes = [];
  const recruitmentCalls = [];
  const placementCalls = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
    async recordRecruitmentWorkflow(payload) {
      recruitmentCalls.push(payload);
      data.workspace = payload.workspace;
      data['audit-events'] = [...(data['audit-events'] || []), ...payload.auditEvents];
      return {saved:true,reason:null,duplicate:false};
    },
    async recordPlacementWorkflow(payload) {
      placementCalls.push(payload);
      data.workspace = payload.workspace;
      data['audit-events'] = [...(data['audit-events'] || []), ...payload.auditEvents];
      return {saved:true,reason:null,duplicate:false};
    },
    async listCandidateRegistry() {
      return { rows: [], total: 0, page: 1, pageSize: 1, projectionReady: true, source: 'relational' };
    },
  };
  const sessions = { async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { data, writes, stores, sessions, recruitmentCalls, placementCalls };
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

test('Worker owner opens a replacement case on an existing joined placement and receives server-stamped case history', async () => {
  const previous = baseWorkspace();
  previous.clients = [{ id: 'client-1', name: 'Client One', company: 'Client One' }];
  previous.requirements = [{ id: 'job-1', status: 'Open', role: 'Sales Manager', clientId: 'client-1', client: 'Client One' }];
  previous.workspaceData.Placements = [{
    id: 'placement-1',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'client-1',
    client: 'Client One',
    requirementId: 'job-1',
    role: 'Sales Manager',
    status: 'Joined',
    joiningDate: '2026-01-01',
    guaranteeDays: 90,
    guaranteeUntil: '',
    replacementCaseStatus: 'Not applicable',
  }];
  const h = harness({ workspace: previous });
  const input = structuredClone(previous);
  input.workspaceData.Placements[0].replacementCaseStatus = 'Reported';
  input.workspaceData.Placements[0].replacementReason = 'Candidate resigned shortly after joining.';
  input.workspaceData.Placements[0].requestedResolution = 'Replacement candidate';
  const fixedNow = () => new Date('2026-02-01T10:00:00.000Z').getTime();
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: fixedNow });
  assert.equal(response.status, 200);
  const body = await response.json();
  const saved = body.workspace.workspaceData.Placements[0];
  assert.equal(saved.guaranteeUntil, '2026-04-01');
  assert.equal(saved.replacementReportedAt, '2026-02-01');
  assert.equal(saved.replacementOpenedBy, owner.id);
  assert.equal(saved.replacementCaseHistory.length, 1);
  assert.equal(saved.replacementCaseHistory[0].actorId, owner.id);
  assert.equal(h.placementCalls.length, 1);
  assert.equal(h.placementCalls[0].placementRows[0].placement_id, 'placement-1');
  assert.equal(h.placementCalls[0].guaranteeRows[0].case_status, 'Reported');
  assert.equal(h.placementCalls[0].guaranteeEvents.length, 1);
  assert.equal(h.data['audit-events'].some((event) => event.entityType === 'Placement'), true);
});

test('Worker rejects replacement claims with cross-workspace client links', async () => {
  const previous = baseWorkspace();
  previous.clients = [{ id: 'client-1', name: 'Client One', company: 'Client One' }];
  previous.requirements = [];
  previous.workspaceData.Placements = [{
    id: 'placement-1',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'client-1',
    client: 'Client One',
    role: 'Sales Manager',
    status: 'Joined',
    joiningDate: '2026-01-01',
    guaranteeDays: 90,
    guaranteeUntil: '2026-04-01',
    replacementCaseStatus: 'Not applicable',
  }];
  const h = harness({ workspace: previous });
  const input = structuredClone(previous);
  input.workspaceData.Placements[0].clientId = 'another-workspace-client';
  input.workspaceData.Placements[0].replacementCaseStatus = 'Reported';
  input.workspaceData.Placements[0].replacementReason = 'Candidate resigned shortly after joining.';
  input.workspaceData.Placements[0].requestedResolution = 'Other';
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-02-01T10:00:00.000Z').getTime() });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /client in this workspace/i);
  assert.equal(h.data.workspace.workspaceData.Placements[0].clientId, 'client-1');
});

test('Worker placement manager cannot close a replacement case', async () => {
  const manager = { ...owner, id: 'manager-1', roleId: 'placement-manager', isOwner: false };
  const previous = baseWorkspace();
  previous.workspaceData.Placements = [{
    id: 'placement-1',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'client-1',
    client: 'Client One',
    role: 'Sales Manager',
    status: 'Joined',
    joiningDate: '2026-01-01',
    guaranteeDays: 90,
    guaranteeUntil: '2026-04-01',
    replacementCaseStatus: 'Under review',
    replacementCaseId: 'case-1',
    replacementReason: 'Candidate resigned shortly after joining.',
    requestedResolution: 'Fee credit',
  }];
  const h = harness({ actor: manager, workspace: previous });
  const input = structuredClone(previous);
  input.workspaceData.Placements[0].replacementCaseStatus = 'Resolved';
  input.workspaceData.Placements[0].resolutionNotes = 'Fee credit approved after review.';
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-02-01T10:00:00.000Z').getTime() });
  assert.equal(response.status, 403);
  assert.match((await response.json()).error, /workspace owner/i);
  assert.equal(h.data.workspace.workspaceData.Placements[0].replacementCaseStatus, 'Under review');
});

test('Worker creates a new offer draft with server-generated required document rows', async () => {
  const h = harness();
  const input = baseWorkspace();
  input.workspaceData.Placements = [{
    id: 'placement-offer-1',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'client-1',
    client: 'Client One',
    role: 'Sales Manager',
    status: 'Offer Draft',
    offerChecklist: [],
  }];
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T08:30:00.000Z').getTime() });
  assert.equal(response.status, 200);
  const saved = (await response.json()).workspace.workspaceData.Placements[0];
  assert.equal(saved.offerChecklist.length, 7);
  assert.equal(new Set(saved.offerChecklist.map((item) => item.id)).size, 7);
  assert.ok(saved.offerChecklist.every((item) => item.required && !item.done));
  assert.equal(h.placementCalls.length, 1);
  assert.equal(h.placementCalls[0].placementRows[0].placement_id, 'placement-offer-1');
  assert.equal(h.placementCalls[0].offerDocumentRows.length, 7);
});

test('Worker fails closed when placement relational persistence is unavailable', async () => {
  const h = harness();
  delete h.stores.recordPlacementWorkflow;
  const input = baseWorkspace();
  input.workspaceData.Placements = [{
    id: 'placement-unavailable-1',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'client-1',
    client: 'Client One',
    role: 'Sales Manager',
    status: 'Offer Draft',
  }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, 'PLACEMENT_PERSISTENCE_UNAVAILABLE');
  assert.deepEqual(h.data.workspace.workspaceData.Placements, []);
});

test('Worker blocks joining until required offer documents are complete', async () => {
  const previous = baseWorkspace();
  previous.workspaceData.Placements = [{
    id: 'placement-accepted-1',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'client-1',
    client: 'Client One',
    role: 'Sales Manager',
    offerDate: '2026-11-01',
    offerAmount: 1200000,
    status: 'Offer Accepted',
    guaranteeDays: 90,
    replacementCaseStatus: 'Not applicable',
    offerChecklist: [
      { id: 'doc-offer', label: 'Offer letter', required: true, done: false, completedAt: '', completedBy: '' },
      { id: 'doc-joining', label: 'Joining confirmation', required: true, done: false, completedAt: '', completedBy: '' },
    ],
  }];
  const h = harness({ workspace: previous });
  const input = structuredClone(previous);
  input.workspaceData.Placements[0].status = 'Joined';
  input.workspaceData.Placements[0].joiningDate = '2026-11-26';
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T08:30:00.000Z').getTime() });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Complete every required offer document/i);
  assert.equal(h.data.workspace.workspaceData.Placements[0].status, 'Offer Accepted');
});

test('Worker stamps document completion from the authenticated actor before accepting a joined placement', async () => {
  const previous = baseWorkspace();
  previous.workspaceData.Placements = [{
    id: 'placement-accepted-2',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'client-1',
    client: 'Client One',
    role: 'Sales Manager',
    offerDate: '2026-11-01',
    offerAmount: 1200000,
    status: 'Offer Accepted',
    guaranteeDays: 90,
    replacementCaseStatus: 'Not applicable',
    offerChecklist: [
      { id: 'doc-offer', label: 'Offer letter', required: true, done: false, completedAt: '', completedBy: '' },
      { id: 'doc-joining', label: 'Joining confirmation', required: true, done: false, completedAt: '', completedBy: '' },
    ],
  }];
  const h = harness({ workspace: previous });
  const input = structuredClone(previous);
  const placement = input.workspaceData.Placements[0];
  placement.status = 'Joined';
  placement.joiningDate = '2026-11-26';
  placement.offerChecklist = placement.offerChecklist.map((item) => ({ ...item, done: true, completedAt: '2000-01-01T00:00:00.000Z', completedBy: 'attacker' }));
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T08:30:00.000Z').getTime() });
  assert.equal(response.status, 200);
  const saved = (await response.json()).workspace.workspaceData.Placements[0];
  assert.equal(saved.status, 'Joined');
  assert.ok(saved.offerChecklist.every((item) => item.completedAt === '2026-11-26T08:30:00.000Z' && item.completedBy === owner.id));
  assert.equal(saved.offerChecklistHistory.length, 2);
  assert.ok(saved.offerChecklistHistory.every((event) => event.actorId === owner.id));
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


function interviewWorkspace(base = baseWorkspace(), overrides = {}) {
  base.clients = [{ id: 'client-1', name: 'Client One', company: 'Client One' }];
  base.requirements = [{ id: 'job-1', status: 'Open', role: 'Sales Manager', clientId: 'client-1', client: 'Client One' }];
  base.candidates = [withCapturedConsent({ id: 'candidate-1', name: 'Candidate One', submissions: [{ requirementId: 'job-1', stage: 'Interview' }] })];
  base.interviews = [{
    id: 'interview-1',
    recordCode: 'INT-0001',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    requirementId: 'job-1',
    clientId: 'client-1',
    client: 'Client One',
    role: 'Sales Manager',
    round: 'Round 1',
    date: '2026-11-27',
    time: '10:30',
    timeZone: 'Asia/Kolkata',
    durationMinutes: 60,
    type: 'Video',
    interviewer: 'Hiring Manager',
    meetingLink: 'https://meet.example.test/room/1',
    status: 'Scheduled',
    outcome: '',
    feedback: '',
    followUpDate: '',
    history: [],
    ...overrides,
  }];
  return base;
}

test('Worker persists a scheduled interview with server-owned actor and activity history', async () => {
  const h = harness();
  const input = interviewWorkspace();
  const fixedNow = () => new Date('2026-11-26T09:00:00.000Z').getTime();
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: fixedNow });
  assert.equal(response.status, 200);
  const body = await response.json();
  const saved = body.workspace.interviews[0];
  assert.equal(saved.createdBy, owner.id);
  assert.equal(saved.updatedBy, owner.id);
  assert.equal(saved.history.length, 1);
  assert.equal(saved.history[0].actorId, owner.id);
  assert.equal(saved.history[0].action, 'scheduled');
  assert.equal(saved.history[0].at, '2026-11-26T09:00:00.000Z');
  assert.equal(h.data.workspace.interviews[0].meetingLink, 'https://meet.example.test/room/1');
  assert.equal(h.recruitmentCalls.length, 1);
  assert.equal(h.recruitmentCalls[0].interviews[0].startAtUtc, '2026-11-27T05:00:00.000Z');
  assert.equal(h.recruitmentCalls[0].interviewEvents[0].action, 'scheduled');
});

test('Worker rejects forged interview history before workspace persistence', async () => {
  const h = harness();
  const input = interviewWorkspace();
  input.interviews[0].history = [{ id: 'fake-event', actorId: 'attacker', at: '2000-01-01T00:00:00.000Z' }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /cannot supply their own activity history/);
  assert.equal(h.data.workspace.interviews.length, 0);
});

test('Worker rejects an interview candidate ID outside the current workspace', async () => {
  const h = harness();
  const input = interviewWorkspace();
  input.interviews[0].candidateId = 'candidate-from-another-tenant';
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /candidate could not be found/);
  assert.equal(h.data.workspace.interviews.length, 0);
});

test('Interview-only role can schedule interviews without gaining candidate write access', async () => {
  const coordinator = { ...owner, id: 'coordinator-1', roleId: 'interview-coordinator', isOwner: false };
  const current = baseWorkspace();
  current.clients = [{ id: 'client-1', name: 'Client One', company: 'Client One' }];
  current.requirements = [{ id: 'job-1', status: 'Open', role: 'Sales Manager', clientId: 'client-1', client: 'Client One' }];
  current.candidates = [{ id: 'candidate-1', name: 'Candidate One', submissions: [{ requirementId: 'job-1', stage: 'Interview' }] }];
  const h = harness({ actor: coordinator, workspace: current });
  const input = interviewWorkspace(structuredClone(current));
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(response.status, 200);
  assert.equal(h.data.workspace.interviews.length, 1);
  assert.equal(h.data.workspace.candidates[0].name, 'Candidate One');
  assert.equal(h.data.workspace.interviews[0].history[0].actorId, coordinator.id);
});

test('Candidate-only role cannot inject interview records through a workspace write', async () => {
  const recruiter = { ...owner, id: 'recruiter-2', roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  const input = interviewWorkspace();
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(response.status, 200);
  assert.equal(h.data.workspace.interviews.length, 0);
});


test('Worker requires dated Captured consent before creating an interview', async () => {
  const h = harness();
  const input = interviewWorkspace();
  input.candidates[0].consentStatus = 'Not captured';
  input.candidates[0].consentDate = '';
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /valid, dated Captured candidate consent/);
  assert.equal(h.data.workspace.interviews.length, 0);
});

test('Worker rejects scheduling against a rejected submission or closed requirement', async () => {
  const rejectedHarness = harness();
  const rejected = interviewWorkspace();
  rejected.candidates[0].submissions[0].stage = 'Rejected';
  const rejectedResponse = await handleWorkspaceRoute(request('PUT', rejected), { ...rejectedHarness, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(rejectedResponse.status, 400);
  assert.match((await rejectedResponse.json()).error, /exactly one active submission/);
  assert.equal(rejectedHarness.data.workspace.interviews.length, 0);

  const closedHarness = harness();
  const closed = interviewWorkspace();
  closed.requirements[0].status = 'Closed';
  const closedResponse = await handleWorkspaceRoute(request('PUT', closed), { ...closedHarness, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(closedResponse.status, 400);
  assert.match((await closedResponse.json()).error, /closed or inactive requirement/);
  assert.equal(closedHarness.data.workspace.interviews.length, 0);
});

test('Worker blocks consent withdrawal through generic workspace writes', async () => {
  const previous = interviewWorkspace();
  const h = harness({ workspace: previous });
  const next = structuredClone(previous);
  next.candidates[0].consentStatus = 'Withdrawn';
  next.candidates[0].consentWithdrawnAt = '2026-11-26T08:55:00.000Z';
  const response = await handleWorkspaceRoute(request('PUT', next), { ...h, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /server-mediated consent/i);
  assert.equal(h.data.workspace.candidates[0].consentStatus, 'Captured');
  assert.equal(h.data.workspace.interviews[0].status, 'Scheduled');
});

test('Worker rejects a double-booked interviewer across overlapping interview windows', async () => {
  const h = harness();
  const input = interviewWorkspace();
  input.candidates.push(withCapturedConsent({ id: 'candidate-2', name: 'Candidate Two', submissions: [] }, '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b782'));
  input.interviews.push({
    ...input.interviews[0],
    id: 'interview-2',
    recordCode: 'INT-0002',
    candidateId: 'candidate-2',
    candidate: 'Candidate Two',
    requirementId: '',
    clientId: '',
    client: '',
    role: 'Account Manager',
    time: '11:00',
    interviewer: ' hiring manager ',
    history: [],
  });
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Interviewer.*overlapping scheduled interview/);
  assert.equal(h.data.workspace.interviews.length, 0);
});

test('Worker rejects overlapping interviews for the same candidate across different interviewers', async () => {
  const h = harness();
  const input = interviewWorkspace();
  input.interviews.push({
    ...input.interviews[0],
    id: 'interview-2',
    recordCode: 'INT-0002',
    requirementId: '',
    clientId: '',
    client: '',
    role: 'Another role',
    time: '11:00',
    interviewer: 'Different Panelist',
    history: [],
  });
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-11-26T09:00:00.000Z').getTime() });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /Candidate already has an overlapping scheduled interview/);
  assert.equal(h.data.workspace.interviews.length, 0);
});


test('candidate submissions are server-stamped and atomically projected to the tenant ledger', async () => {
  const h = harness();
  h.data.workspace.clients = [{ id: 'client-1', company: 'Client One', name: 'Client One' }];
  h.data.workspace.requirements = [{ id: 'job-1', status: 'Open', role: 'Sales Manager', clientId: 'client-1', client: 'Client One', openings: 1 }];
   h.data.workspace.candidates[0] = withCapturedConsent(h.data.workspace.candidates[0]);
  const input = structuredClone(h.data.workspace);
  input.candidates[0].submissions = [{ id: 'SUB-1', requirementId: 'job-1', stage: 'Submitted', notes: 'Relevant profile' }];
  let captured;
  h.stores.recordCandidatePipeline = async (payload) => {
    captured = payload;
    h.data.workspace = payload.workspace;
    h.data['audit-events'] = [...h.data['audit-events'], ...payload.auditEvents];
    return { saved: true, duplicate: false };
  };
  const response = await handleWorkspaceRoute(request('PUT', input), {
    ...h,
    now: () => Date.parse('2026-11-26T12:00:00.000Z'),
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  const saved = body.workspace.candidates[0].submissions[0];
  assert.equal(saved.createdBy, owner.id);
  assert.equal(saved.stageHistory[0].actorId, owner.id);
  assert.equal(captured.submissions.length, 1);
  assert.equal(captured.submissions[0].serverCreated, true);
  assert.equal(captured.pipelineEvents[0].actorId, owner.id);
  assert.equal(captured.pipelineEvents[0].action, 'submitted');
  assert.equal(body.workspace.requirements[0].status, 'Candidates Submitted');
  assert.equal(h.writes.some((item) => item.key === 'workspace'), false);
});

test('candidate pipeline changes fail closed when the atomic persistence RPC is unavailable', async () => {
  const h = harness();
  h.data.workspace.clients = [{ id: 'client-1', company: 'Client One', name: 'Client One' }];
  h.data.workspace.requirements = [{ id: 'job-1', status: 'Open', role: 'Sales Manager', clientId: 'client-1', client: 'Client One' }];
  h.data.workspace.candidates[0].consentStatus = 'Captured';
  h.data.workspace.candidates[0].consentDate = '2026-11-20';
  const input = structuredClone(h.data.workspace);
  input.candidates[0].submissions = [{ id: 'SUB-1', requirementId: 'job-1', stage: 'Submitted' }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'CANDIDATE_PIPELINE_PERSISTENCE_UNAVAILABLE');
  assert.equal((h.data.workspace.candidates[0].submissions || []).length, 0);
  assert.equal(h.writes.length, 0);
});

test('candidate pipeline optimistic conflicts do not overwrite the latest workspace', async () => {
  const h = harness();
  h.data.workspace.clients = [{ id: 'client-1', company: 'Client One', name: 'Client One' }];
  h.data.workspace.requirements = [{ id: 'job-1', status: 'Open', role: 'Sales Manager', clientId: 'client-1', client: 'Client One' }];
  h.data.workspace.candidates[0].consentStatus = 'Captured';
  h.data.workspace.candidates[0].consentDate = '2026-11-20';
  const input = structuredClone(h.data.workspace);
  input.candidates[0].submissions = [{ id: 'SUB-1', requirementId: 'job-1', stage: 'Submitted' }];
  h.stores.recordCandidatePipeline = async () => ({ saved: false, reason: 'conflict' });
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, 'WORKSPACE_CONFLICT');
  assert.equal((h.data.workspace.candidates[0].submissions || []).length, 0);
});


test('Worker fails closed when relational interview persistence is unavailable',async()=>{const h=harness();delete h.stores.recordRecruitmentWorkflow;const response=await handleWorkspaceRoute(request('PUT',interviewWorkspace()),{...h,now:()=>new Date('2026-11-26T09:00:00.000Z').getTime()});assert.equal(response.status,503);assert.equal((await response.json()).code,'INTERVIEW_PERSISTENCE_UNAVAILABLE');assert.equal(h.data.workspace.interviews.length,0);assert.equal(h.writes.length,0);});
test('Worker maps database overlap violations to a readable schedule conflict',async()=>{const h=harness();h.stores.recordRecruitmentWorkflow=async()=>({saved:false,reason:'schedule_conflict'});const response=await handleWorkspaceRoute(request('PUT',interviewWorkspace()),{...h,now:()=>new Date('2026-11-26T09:00:00.000Z').getTime()});assert.equal(response.status,409);assert.equal((await response.json()).code,'INTERVIEW_SCHEDULE_CONFLICT');assert.equal(h.data.workspace.interviews.length,0);});


test('rejects malformed candidate consent and retention dates before saving workspace', async () => {
  for (const [field, value] of [['consentDate', '2026-02-30'], ['retentionUntil', '2026-13-01'], ['retentionUntil', 'not-a-date']]) {
    const h = harness()
    const input = baseWorkspace()
    input.candidates[0][field] = value
    const response = await handleWorkspaceRoute(request('PUT', input), h)
    assert.equal(response.status, 400)
    assert.match((await response.json()).error, /valid YYYY-MM-DD calendar date/i)
    assert.deepEqual(h.data.workspace, baseWorkspace())
    assert.equal(h.writes.length, 0)
  }
})

test('accepts valid leap-day candidate consent and retention dates', async () => {
  const h = harness()
  const input = baseWorkspace()
  input.candidates[0].consentDate = '2024-02-29'
  input.candidates[0].retentionUntil = '2028-02-29'
  const response = await handleWorkspaceRoute(request('PUT', input), h)
  assert.equal(response.status, 200)
  assert.equal(h.data.workspace.candidates[0].retentionUntil, '2028-02-29')
})


function interviewReadRequest(search = '') {
  const url = new URL('https://recruitos.test/api/workspace');
  url.searchParams.set('view', 'interviews');
  for (const [key, value] of new URLSearchParams(search)) url.searchParams.set(key, value);
  return new Request(url, { headers: { Cookie: `recruitos_session=${token}` } });
}

const interviewReadRow = {
  id: 'interview-1',
  recordCode: 'INT-0001',
  candidateId: 'candidate-1',
  candidate: 'Candidate One',
  candidateCode: 'CAN-001',
  requirementId: 'job-1',
  clientId: 'client-1',
  client: 'Client One',
  role: 'Sales Manager',
  round: 'Round 1',
  date: '2026-11-27',
  time: '10:30',
  timeZone: 'Asia/Kolkata',
  durationMinutes: 60,
  type: 'Video',
  interviewer: 'Hiring Manager',
  meetingLink: 'https://meet.example.test/room/1',
  status: 'Scheduled',
  outcome: '',
  feedback: '',
  followUpDate: null,
  cancelReason: '',
  createdAt: '2026-11-26T09:00:00.000Z',
  createdBy: owner.id,
  updatedAt: '2026-11-26T09:00:00.000Z',
  updatedBy: owner.id,
  history: [],
};

test('Worker interview registry read returns a tenant adapter page after module authorization', async () => {
  const h = harness();
  let captured;
  h.stores.listInterviewRegistry = async (query) => {
    captured = query;
    return { rows: [interviewReadRow], total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational' };
  };
  const response = await handleWorkspaceRoute(interviewReadRequest('status=Scheduled&pageSize=25'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rows[0].id, 'interview-1');
  assert.equal(body.projectionReady, true);
  assert.equal(captured.status, 'Scheduled');
  assert.equal(captured.pageSize, 25);
});

test('Worker interview registry read denies roles without Interviews permission before persistence', async () => {
  const recruiter = { ...owner, id: 'recruiter-read-1', roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  let called = false;
  h.stores.listInterviewRegistry = async () => { called = true; throw new Error('must not read'); };
  const response = await handleWorkspaceRoute(interviewReadRequest(), h);
  assert.equal(response.status, 403);
  assert.equal(called, false);
});

test('Worker interview registry read uses complete compatibility data until exact relational projection is ready', async () => {
  const h = harness();
  h.data.workspace.interviews = [{ ...interviewReadRow }];
  h.stores.listInterviewRegistry = async () => ({
    rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility',
  });
  const response = await handleWorkspaceRoute(interviewReadRequest(), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'workspace_compatibility');
  assert.equal(body.rows[0].id, 'interview-1');
});

test('Worker interview registry read fails closed when its adapter is missing or unavailable', async () => {
  const missing = harness();
  const missingResponse = await handleWorkspaceRoute(interviewReadRequest(), missing);
  assert.equal(missingResponse.status, 503);
  assert.equal((await missingResponse.json()).code, 'INTERVIEW_REGISTRY_READ_UNAVAILABLE');

  const unavailable = harness();
  unavailable.stores.listInterviewRegistry = async () => { throw new Error('database details must not escape'); };
  const unavailableResponse = await handleWorkspaceRoute(interviewReadRequest(), unavailable);
  assert.equal(unavailableResponse.status, 503);
  assert.equal((await unavailableResponse.json()).error, 'Interview registry could not be loaded. Apply the interview registry read migration and retry.');
});

test('Worker interview registry read validates filters before calling the database adapter', async () => {
  const h = harness();
  let called = false;
  h.stores.listInterviewRegistry = async () => { called = true; return {}; };
  const response = await handleWorkspaceRoute(interviewReadRequest('status=Booked'), h);
  assert.equal(response.status, 400);
  assert.equal(called, false);
});


function placementReadRequest(search = '') {
  const url = new URL('https://recruitos.test/api/workspace');
  if (search) url.search = search;
  return new Request(url, { headers: { Cookie: 'recruitos_session=' + token } });
}
const placementReadRow = {
  id: 'placement-read-1', recordCode: 'PLC-READ-1',
  candidateId: 'candidate-1', candidate: 'Candidate One',
  clientId: 'client-1', client: 'Client One',
  requirementId: 'job-1', role: 'Engineer',
  recruiterId: 'recruiter-1', recruiter: 'Recruiter One',
  vendorId: 'vendor-1', vendor: 'Vendor One',
  status: 'Joined', offerDate: '2026-11-01', joiningDate: '2026-11-10',
  currency: 'INR', guaranteeDays: 90, guaranteeUntil: '2027-02-08',
  replacementCaseStatus: 'Not applicable', offerChecklist: [],
  offerChecklistHistory: [], replacementCaseHistory: [],
};

test('Worker placement registry read returns the tenant adapter page after Placements authorization', async () => {
  const h = harness();
  h.stores.listPlacementRegistry = async (query) => {
    assert.equal(query.status, 'Joined');
    return { rows: [placementReadRow], total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational' };
  };
  const response = await handleWorkspaceRoute(placementReadRequest('view=placements&status=Joined'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rows[0].id, 'placement-read-1');
  assert.equal(body.source, 'relational');
});

test('Worker placement registry denies roles without Placements permission before persistence', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  let called = false;
  h.stores.listPlacementRegistry = async () => { called = true; return { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: true }; };
  const response = await handleWorkspaceRoute(placementReadRequest('view=placements'), h);
  assert.equal(response.status, 403);
  assert.equal(called, false);
});

test('Worker placement registry uses the complete workspace compatibility register until projection reconciliation', async () => {
  const h = harness();
  h.data.workspace.workspaceData.Placements = [placementReadRow];
  h.stores.listPlacementRegistry = async () => ({ rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility' });
  const response = await handleWorkspaceRoute(placementReadRequest('view=placements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rows[0].id, 'placement-read-1');
  assert.equal(body.source, 'workspace_compatibility');
});

test('Worker placement registry rejects invalid filters and fails closed when persistence is missing', async () => {
  const invalid = harness();
  let called = false;
  invalid.stores.listPlacementRegistry = async () => { called = true; };
  const invalidResponse = await handleWorkspaceRoute(placementReadRequest('view=placements&status=Unknown'), invalid);
  assert.equal(invalidResponse.status, 400);
  assert.equal(called, false);

  const missing = harness();
  const missingResponse = await handleWorkspaceRoute(placementReadRequest('view=placements'), missing);
  assert.equal(missingResponse.status, 503);
  assert.equal((await missingResponse.json()).code, 'PLACEMENT_REGISTRY_READ_UNAVAILABLE');
});

test('Worker placement registry converts persistence failures to a safe 503', async () => {
  const h = harness();
  h.stores.listPlacementRegistry = async () => { throw new Error('sensitive database detail'); };
  const response = await handleWorkspaceRoute(placementReadRequest('view=placements'), h);
  assert.equal(response.status, 503);
  assert.doesNotMatch(await response.text(), /sensitive database detail/);
});


test('Worker saves vendor payout drafts through the atomic tenant placement RPC', async () => {
  const previous = baseWorkspace();
  previous.requirements = [{ id: 'job-1', status: 'Filled', role: 'Engineer', clientId: 'client-1', client: 'Client One' }];
  previous.workspaceData.Placements = [{
    id: 'placement-1', candidateId: 'candidate-1', candidate: 'Candidate One',
    clientId: 'client-1', client: 'Client One', requirementId: 'job-1', role: 'Engineer',
    recruiterId: null, recruiter: '', vendorId: 'vendor-1', vendor: 'Vendor One',
    status: 'Joined', joiningDate: '2026-11-01', fee: 10000, currency: 'INR',
    guaranteeDays: 90, guaranteeUntil: '2027-01-30', replacementCaseStatus: 'Not applicable',
    offerChecklist: [], offerChecklistHistory: [], replacementCaseHistory: [],
  }];
  previous.workspaceData.Vendors = [{ id: 'vendor-1', name: 'Vendor One', status: 'Active', commissionRate: 50, payouts: [] }];
  const h = harness({ workspace: previous });
  const input = structuredClone(previous);
  input.workspaceData.Vendors[0].payouts = [{
    id: 'browser-payout-id', placementId: 'placement-1', amount: 1000,
    dueDate: '2026-12-10', vendorInvoice: 'VENDOR-INV-1',
    note: 'Approved sourcing commission', status: 'Draft',
  }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 200);
  assert.equal(h.placementCalls.length, 1);
  const payload = h.placementCalls[0];
  assert.equal(payload.vendorPayoutRows.length, 1);
  assert.equal(payload.vendorPayoutRows[0].vendorId, 'vendor-1');
  assert.notEqual(payload.vendorPayoutRows[0].payoutId, 'browser-payout-id');
  assert.equal(payload.vendorPayoutEvents.length, 1);
  assert.equal(payload.vendorPayoutEvents[0].action, 'created');
  assert.deepEqual(payload.vendorPayoutPayments, []);
  assert.equal(h.data.workspace.workspaceData.Vendors[0].payouts[0].status, 'Draft');
});

test('Worker fails closed when vendor payout relational persistence is unavailable', async () => {
  const previous = baseWorkspace();
  previous.requirements = [{ id: 'job-1', status: 'Filled', role: 'Engineer', clientId: 'client-1', client: 'Client One' }];
  previous.workspaceData.Placements = [{
    id: 'placement-1', candidateId: 'candidate-1', candidate: 'Candidate One',
    clientId: 'client-1', client: 'Client One', requirementId: 'job-1', role: 'Engineer',
    vendorId: 'vendor-1', vendor: 'Vendor One', status: 'Joined',
    joiningDate: '2026-11-01', fee: 10000, currency: 'INR',
    guaranteeDays: 90, guaranteeUntil: '2027-01-30', replacementCaseStatus: 'Not applicable',
    offerChecklist: [], offerChecklistHistory: [], replacementCaseHistory: [],
  }];
  previous.workspaceData.Vendors = [{ id: 'vendor-1', name: 'Vendor One', status: 'Active', commissionRate: 50, payouts: [] }];
  const h = harness({ workspace: previous });
  delete h.stores.recordPlacementWorkflow;
  const input = structuredClone(previous);
  input.workspaceData.Vendors[0].payouts = [{
    id: 'browser-payout-id', placementId: 'placement-1', amount: 1000,
    dueDate: '2026-12-10', vendorInvoice: 'VENDOR-INV-1',
    note: 'Approved sourcing commission', status: 'Draft',
  }];
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'VENDOR_PAYOUT_PERSISTENCE_UNAVAILABLE');
  assert.deepEqual(h.data.workspace.workspaceData.Vendors[0].payouts, []);
});


function agreementReadRequest(search = '') {
  const url = new URL('https://recruitos.test/api/workspace');
  if (search) url.search = search;
  return new Request(url, { headers: { Cookie: 'recruitos_session=' + token } });
}

const agreementReadRow = {
  id: 'agreement-read-1', recordCode: 'AGR-READ-1', clientId: 'client-1',
  client: 'Client One', agreement: 'Client One MSA', type: 'MSA', status: 'Active',
  feeModel: 'Contingency percentage', feeRate: 8.33, fixedFee: 0,
  retainerAmount: 0, shortlistAmount: 0, completionAmount: 0, staffingRate: 0,
  staffingUnit: '', paymentTerms: 'Net 30', replacementDays: 90, noticePeriod: '30 days',
  startDate: '2026-01-01', endDate: '2027-01-01', value: 100000, currency: 'INR',
  currentVersion: 2, versionCount: 2, eventCount: 3,
};

test('Worker agreement registry read returns the tenant adapter page after Agreements authorization', async () => {
  const h = harness();
  h.stores.listAgreementRegistry = async (query) => {
    assert.equal(query.status, 'Active');
    assert.equal(query.type, 'MSA');
    assert.equal(query.clientId, 'client-1');
    return { rows: [agreementReadRow], total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'relational' };
  };
  const response = await handleWorkspaceRoute(agreementReadRequest('view=agreements&status=Active&type=MSA&clientId=client-1'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rows[0].id, 'agreement-read-1');
  assert.equal(body.source, 'relational');
});

test('Worker agreement registry denies roles without Agreements permission before persistence', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  let called = false;
  h.stores.listAgreementRegistry = async () => { called = true; return {}; };
  const response = await handleWorkspaceRoute(agreementReadRequest('view=agreements'), h);
  assert.equal(response.status, 403);
  assert.equal(called, false);
});

test('Worker agreement registry validates filters before calling the tenant adapter', async () => {
  const h = harness();
  let called = false;
  h.stores.listAgreementRegistry = async () => { called = true; return {}; };
  const response = await handleWorkspaceRoute(agreementReadRequest('view=agreements&type=Unknown'), h);
  assert.equal(response.status, 400);
  assert.equal(called, false);
});

test('Worker agreement registry uses the complete compatibility register when projection is incomplete', async () => {
  const previous = baseWorkspace();
  previous.workspaceData.Agreements = [agreementReadRow];
  const h = harness({ workspace: previous });
  h.stores.listAgreementRegistry = async () => ({
    rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility',
  });
  const response = await handleWorkspaceRoute(agreementReadRequest('view=agreements'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'workspace_compatibility');
  assert.equal(body.rows[0].id, 'agreement-read-1');
});

test('Worker agreement registry fails closed when persistence is missing or unavailable', async () => {
  const missing = harness();
  const missingResponse = await handleWorkspaceRoute(agreementReadRequest('view=agreements'), missing);
  assert.equal(missingResponse.status, 503);
  assert.equal((await missingResponse.json()).code, 'AGREEMENT_REGISTRY_READ_UNAVAILABLE');

  const unavailable = harness();
  unavailable.stores.listAgreementRegistry = async () => { throw new Error('database details must not escape'); };
  const unavailableResponse = await handleWorkspaceRoute(agreementReadRequest('view=agreements'), unavailable);
  assert.equal(unavailableResponse.status, 503);
  assert.equal((await unavailableResponse.json()).error, 'Agreement registry could not be loaded. Apply the agreement registry read migration and reconcile legacy records before paging.');
});
