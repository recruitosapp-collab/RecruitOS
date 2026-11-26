import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors'], canEdit: true, canManageTeam: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false },
  { id: 'placement-manager', name: 'Placement Manager', modules: ['Placements'], canEdit: true, canManageTeam: false },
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
function harness({ actor = owner, workspace = baseWorkspace(), settings = {} } = {}) {
  const data = { users: [actor], roles, workspace, settings, 'audit-events': [] };
  const writes = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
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

test('Worker owner opens a replacement case and receives server-stamped case history', async () => {
  const h = harness();
  const input = baseWorkspace();
  input.clients = [{ id: 'client-1', name: 'Client One', company: 'Client One' }];
  input.requirements = [{ id: 'job-1', status: 'Open', role: 'Sales Manager', clientId: 'client-1', client: 'Client One' }];
  input.workspaceData.Placements = [{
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
    replacementCaseStatus: 'Reported',
    replacementReason: 'Candidate resigned shortly after joining.',
    requestedResolution: 'Replacement candidate',
  }];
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
  assert.equal(h.data['audit-events'].some((event) => event.entityType === 'Placement'), true);
});

test('Worker rejects replacement claims with cross-workspace client links', async () => {
  const h = harness();
  const input = baseWorkspace();
  input.clients = [{ id: 'client-1', name: 'Client One', company: 'Client One' }];
  input.requirements = [];
  input.workspaceData.Placements = [{
    id: 'placement-1',
    candidateId: 'candidate-1',
    candidate: 'Candidate One',
    clientId: 'another-workspace-client',
    client: 'Client One',
    role: 'Sales Manager',
    status: 'Joined',
    joiningDate: '2026-01-01',
    guaranteeDays: 90,
    replacementCaseStatus: 'Reported',
    replacementReason: 'Candidate resigned shortly after joining.',
    requestedResolution: 'Other',
  }];
  const response = await handleWorkspaceRoute(request('PUT', input), { ...h, now: () => new Date('2026-02-01T10:00:00.000Z').getTime() });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /client in this workspace/i);
  assert.equal(h.data.workspace.workspaceData.Placements.length, 0);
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
