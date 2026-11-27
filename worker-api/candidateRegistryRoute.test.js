import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const owner = { id: 'user-owner', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews', 'Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors'], canEdit: true, canManageTeam: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true, canManageTeam: false },
  { id: 'placement-manager', name: 'Placement Manager', modules: ['Placements'], canEdit: true, canManageTeam: false },
];
const token = 'candidate-registry-test-session-abcdefghijklmnopqrstuvwxyz';
const baseWorkspace = () => ({
  clients: [{ id: 'client-1', company: 'Acme India' }],
  requirements: [{ id: 'requirement-1', clientId: 'client-1', status: 'Open' }],
  candidates: [{
    id: 'candidate-1', recordCode: 'CND-00001', name: 'Asha Rao', role: 'Engineer',
    email: 'asha@example.com', phone: '+91 98765 43210', location: 'Delhi', experience: '5 years',
    skills: ['React', 'Node.js'], status: 'Sourced', source: 'Referral', consentStatus: 'Not captured',
    workHistory: ['Acme · Engineer · 2021–2024'], education: ['B.Tech · 2020'], activities: [], submissions: [],
  }],
  interviews: [],
  workspaceData: {
    Recruiters: [{ id: 'recruiter-1', name: 'Recruiter One', status: 'Active' }],
    Vendors: [{ id: 'vendor-1', name: 'Vendor One', status: 'Active' }],
    Placements: [], Agreements: [], Invoices: [], Collections: [],
  },
});
function request(method = 'GET', workspace, path = '/api/workspace') {
  return new Request('https://recruitos.test' + path, {
    method,
    headers: { Cookie: `recruitos_session=${token}`, ...(workspace ? { 'Content-Type': 'application/json' } : {}) },
    body: workspace ? JSON.stringify({ workspace }) : undefined,
  });
}
function harness({ actor = owner, workspace = baseWorkspace(), settings = {}, candidateRegistryPage } = {}) {
  const data = { users: [actor], roles, workspace, settings, 'audit-events': [] };
  const reads = [];
  const writes = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
    async listCandidateRegistry(query) {
      reads.push(query);
      return candidateRegistryPage || { rows: [{ id: 'candidate-1', name: 'Asha Rao' }], total: 1, page: query.page, pageSize: query.pageSize, projectionReady: true, source: 'relational' };
    },
    async recordCandidatePipeline(payload) {
      writes.push({ key: 'candidate-workflow', payload });
      data.workspace = payload.workspace;
      data['audit-events'] = [...(data['audit-events'] || []), ...payload.auditEvents];
      return { saved: true, reason: null, duplicate: false };
    },
    async recordRecruitmentWorkflow(payload) {
      writes.push({ key: 'recruitment-workflow', payload });
      data.workspace = payload.workspace;
      return { saved: true, reason: null, duplicate: false };
    },
    async recordPlacementWorkflow(payload) {
      writes.push({ key: 'placement-workflow', payload });
      data.workspace = payload.workspace;
      return { saved: true, reason: null, duplicate: false };
    },
  };
  const sessions = { async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { data, reads, writes, stores, sessions };
}

test('candidate directory reads a bounded tenant registry page after Candidates permission checks', async () => {
  const recruiter = { ...owner, roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  const response = await handleWorkspaceRoute(request('GET', undefined, '/api/workspace?view=candidates&q=Asha&status=Sourced&recruiterId=recruiter-1&vendorId=vendor-1&page=1&pageSize=25'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rows[0].id, 'candidate-1');
  assert.equal(h.reads.length, 1);
  assert.equal(h.reads[0].query, 'Asha');
  assert.equal(h.reads[0].recruiterId, 'recruiter-1');
  assert.equal(h.reads[0].vendorId, 'vendor-1');
  assert.equal(h.reads[0].pageSize, 25);
});

test('candidate directory denies roles without Candidates read permission before registry access', async () => {
  const manager = { ...owner, roleId: 'placement-manager', isOwner: false };
  const h = harness({ actor: manager });
  const response = await handleWorkspaceRoute(request('GET', undefined, '/api/workspace?view=candidates'), h);
  assert.equal(response.status, 403);
  assert.equal(h.reads.length, 0);
});

test('candidate directory falls back to the complete workspace register while projection is incomplete', async () => {
  const h = harness({ candidateRegistryPage: { rows: [], total: 0, page: 1, pageSize: 25, projectionReady: false, source: 'workspace_compatibility' } });
  const response = await handleWorkspaceRoute(request('GET', undefined, '/api/workspace?view=candidates&q=Asha'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'workspace_compatibility');
  assert.equal(body.total, 1);
  assert.equal(body.rows[0].id, 'candidate-1');
});

test('candidate directory rejects invalid filters before calling the tenant registry', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(request('GET', undefined, '/api/workspace?view=candidates&status=Hired'), h);
  assert.equal(response.status, 400);
  assert.equal(h.reads.length, 0);
});

test('candidate profile changes use the atomic candidate registry workflow and append server audit events', async () => {
  const h = harness();
  const input = structuredClone(h.data.workspace);
  input.candidates[0].location = 'Gurugram';
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 200);
  const write = h.writes.find((entry) => entry.key === 'candidate-workflow');
  assert.ok(write);
  assert.equal(write.payload.candidateRows.length, 1);
  assert.equal(write.payload.candidateEvents.length, 1);
  assert.deepEqual(write.payload.candidateEvents[0].changedFields, ['location']);
  assert.equal(h.data.workspace.candidates[0].location, 'Gurugram');
});

test('candidate profile editor cannot self-assert captured or withdrawn consent', async () => {
  const h = harness();
  const input = structuredClone(h.data.workspace);
  input.candidates[0].consentStatus = 'Captured';
  input.candidates[0].consentDate = '2026-11-20';
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 409);
  assert.equal(h.writes.length, 0);
});

test('candidate vendor/source attribution is immutable after a requirement submission', async () => {
  const workspace = baseWorkspace();
  workspace.candidates[0].submissions = [{ id: 'SUB-1', requirementId: 'requirement-1', source: 'Referral' }];
  const h = harness({ workspace });
  const input = structuredClone(workspace);
  input.candidates[0].source = 'LinkedIn';
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 400);
  assert.equal(h.writes.length, 0);
});
