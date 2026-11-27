import assert from 'node:assert/strict';
import test from 'node:test';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const token = 'agreement-export-session-token-123456';
const owner = { id: 'owner-1', name: 'Owner', email: 'owner@example.test', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Owner', modules: ['Agreements'], canEdit: true },
  { id: 'recruiter', name: 'Recruiter', modules: ['Candidates'], canEdit: true },
  { id: 'agreement-viewer', name: 'Agreement Viewer', modules: ['Agreements'], canEdit: false },
];
const agreement = {
  id: 'agreement-1', recordCode: 'AGR-001', clientId: 'client-1', client: 'Acme India',
  agreement: 'Acme MSA', type: 'MSA', status: 'Active', feeModel: 'Contingency percentage',
  feeRate: 8.33, fixedFee: 0, retainerAmount: 0, shortlistAmount: 0, completionAmount: 0,
  staffingRate: 0, staffingUnit: '', paymentTerms: 'Net 30', replacementDays: 90,
  noticePeriod: '30 days', startDate: '2026-01-01', endDate: '2027-01-01', value: 100000,
  currency: 'INR', currentVersion: 1, approvedAt: null, createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z', versionCount: 1, eventCount: 0,
};
const workspace = { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: { Agreements: [agreement] } };
const makeRequest = (query) => new Request('https://recruitos.test/api/workspace?' + query, { method: 'GET', headers: { Cookie: 'recruitos_session=' + token } });

function harness({ actor = owner, exportResult = { rows: [agreement], total: 1, projectionReady: true, tooMany: false }, exportInstalled = true, workspaceData = workspace } = {}) {
  const data = { users: [actor], roles, settings: {}, workspace: workspaceData, 'audit-events': [] };
  const writes = [];
  let exportCalls = 0;
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async writeStore(key, value) { data[key] = value; writes.push({ key, value }); },
    ...(exportInstalled ? { async exportAgreementRegistry() { exportCalls += 1; return exportResult; } } : {}),
  };
  const sessions = { async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; } };
  return { data, writes, stores, sessions, get exportCalls() { return exportCalls; } };
}

test('owner export returns bounded CSV and appends an export audit event', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(makeRequest('view=agreements&export=csv&q=Acme'), h);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/csv/i);
  assert.match(response.headers.get('content-disposition'), /RecruitOS-agreements-\d{4}-\d{2}-\d{2}\.csv/);
  assert.ok((await response.text()).startsWith('\uFEFF'));
  assert.equal(h.exportCalls, 1);
  assert.equal(h.data['audit-events'][0].action, 'exported');
  assert.equal(h.data['audit-events'][0].entityType, 'Agreement Registry');
});

test('agreement export requires module access before invoking persistence', async () => {
  const recruiter = { ...owner, id: 'recruiter-1', roleId: 'recruiter', isOwner: false };
  const h = harness({ actor: recruiter });
  const response = await handleWorkspaceRoute(makeRequest('view=agreements&export=csv'), h);
  assert.equal(response.status, 403);
  assert.equal(h.exportCalls, 0);
});

test('agreement module viewers cannot export without owner/editor permission', async () => {
  const viewer = { ...owner, id: 'agreement-viewer-1', roleId: 'agreement-viewer', isOwner: false };
  const h = harness({ actor: viewer });
  const response = await handleWorkspaceRoute(makeRequest('view=agreements&export=csv'), h);
  assert.equal(response.status, 403);
  assert.equal(h.exportCalls, 0);
});

test('agreement export fails closed above the 5000-record cap without partial CSV', async () => {
  const h = harness({ exportResult: { rows: [], total: 5001, projectionReady: true, tooMany: true } });
  const response = await handleWorkspaceRoute(makeRequest('view=agreements&export=csv'), h);
  assert.equal(response.status, 413);
  assert.equal((await response.json()).code, 'AGREEMENT_EXPORT_LIMIT_EXCEEDED');
  assert.equal(h.data['audit-events'].length, 0);
});

test('agreement export uses the complete validated compatibility register when projection is not ready', async () => {
  const h = harness({ exportResult: { rows: [], total: 0, projectionReady: false, tooMany: false } });
  const response = await handleWorkspaceRoute(makeRequest('view=agreements&export=csv'), h);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Acme MSA/);
  assert.equal(h.data['audit-events'][0].action, 'exported');
});

test('agreement export rejects unknown formats and missing persistence', async () => {
  const unsupported = await handleWorkspaceRoute(makeRequest('view=agreements&export=pdf'), harness());
  assert.equal(unsupported.status, 400);
  const missing = await handleWorkspaceRoute(makeRequest('view=agreements&export=csv'), harness({ exportInstalled: false }));
  assert.equal(missing.status, 503);
});

test('agreement export rejects page controls to prevent ambiguous partial exports', async () => {
  const response = await handleWorkspaceRoute(makeRequest('view=agreements&export=csv&page=2'), harness());
  assert.equal(response.status, 400);
});
