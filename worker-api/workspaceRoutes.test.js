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
  for (const [field, value] of [['consentDate', '2026-02-30'], ['retentionUntil', '2026-13-01'], ['retentionUntil', 'not-a-date']]) {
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

test('accepts valid leap-day candidate consent and retention dates', async () => {
  const h = harness();
  const input = baseWorkspace();
  input.candidates[0].consentDate = '2024-02-29';
  input.candidates[0].retentionUntil = '2028-02-29';
  const response = await handleWorkspaceRoute(request('PUT', input), h);
  assert.equal(response.status, 200);
  assert.equal(h.data.workspace.candidates[0].retentionUntil, '2028-02-29');
});
