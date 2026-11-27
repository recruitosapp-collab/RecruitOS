import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWorkspaceRoute } from './workspaceRoutes.js';

const owner = { id: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566', name: 'Owner', roleId: 'owner', isOwner: true, active: true };
const roles = [
  { id: 'owner', name: 'Agency Owner', modules: ['Invoices', 'Collections'], canEdit: true },
  { id: 'invoice-reader', name: 'Invoice Reader', modules: ['Invoices'], canEdit: false },
];
const token = 'finance-registry-session-token';
const invoice = { id: 'invoice-1', invoice: 'INV-001', clientId: 'client-1', client: 'Northstar', amount: 1180, status: 'Sent', issued: '2026-11-01' };
const receipt = { id: 'receipt-1', invoiceId: 'invoice-1', invoice: 'INV-001', clientId: 'client-1', received: 500, status: 'Partial' };
const baseWorkspace = () => ({ clients: [], requirements: [], candidates: [], interviews: [], workspaceData: {
  Agreements: [], Placements: [], Invoices: [invoice], Collections: [receipt], Recruiters: [], Vendors: [],
} });
function request(view, params = '') {
  return new Request('https://recruitos.test/api/workspace?view=' + view + (params ? '&' + params : ''), {
    method: 'GET', headers: { Cookie: 'recruitos_session=' + token },
  });
}
function harness({ actor = owner, workspace = baseWorkspace(), listFinanceRegistry = async () => ({ rows: [], total: 0, page: 1, pageSize: 25, projectionReady: true, source: 'workspace_jsonb' }) } = {}) {
  const data = { users: [actor], roles, settings: {}, workspace };
  const calls = [];
  const stores = {
    async readStore(key) { return data[key] ?? null; },
    async listFinanceRegistry(query) { calls.push(query); return listFinanceRegistry(query); },
  };
  const sessions = { async get(value) { assert.equal(value, token); return { userId: actor.id, expiresAt: Date.now() + 60_000 }; }, async revoke() {} };
  return { data, calls, stores, sessions };
}

test('Worker invoice read enforces module access and returns the bounded RPC page', async () => {
  const h = harness({ listFinanceRegistry: async () => ({ rows: [invoice], total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'workspace_jsonb' }) });
  const response = await handleWorkspaceRoute(request('invoices', 'q=Northstar&status=Sent'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.rows[0].invoice, 'INV-001');
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].view, 'invoices');
  assert.equal(h.calls[0].status, 'Sent');
});

test('Worker collections read passes invoice and owner filters to tenant persistence', async () => {
  const h = harness({ listFinanceRegistry: async () => ({ rows: [receipt], total: 1, page: 1, pageSize: 25, projectionReady: true, source: 'workspace_jsonb' }) });
  const response = await handleWorkspaceRoute(request('collections', 'invoiceId=invoice-1&ownerId=finance-1&owner=Finance%20Team'), h);
  assert.equal(response.status, 200);
  assert.equal(h.calls[0].view, 'collections');
  assert.equal(h.calls[0].invoiceId, 'invoice-1');
  assert.equal(h.calls[0].ownerId, 'finance-1');
  assert.equal(h.calls[0].owner, 'Finance Team');
});

test('Worker denies finance registers to roles without the matching module', async () => {
  const reader = { ...owner, id: 'reader-1', roleId: 'invoice-reader', isOwner: false };
  const h = harness({ actor: reader });
  const response = await handleWorkspaceRoute(request('collections'), h);
  assert.equal(response.status, 403);
  assert.equal(h.calls.length, 0);
});

test('Worker rejects invalid filters before persistence access', async () => {
  const h = harness();
  const response = await handleWorkspaceRoute(request('invoices', 'status=Refunded'), h);
  assert.equal(response.status, 400);
  assert.equal(h.calls.length, 0);
});

test('Worker fails closed when the finance RPC adapter is absent', async () => {
  const h = harness();
  delete h.stores.listFinanceRegistry;
  const response = await handleWorkspaceRoute(request('invoices'), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'FINANCE_REGISTRY_READ_UNAVAILABLE');
});

test('Worker uses only the complete same-tenant workspace register while projection is not ready', async () => {
  const h = harness({ listFinanceRegistry: async () => ({ rows: [], total: 0, projectionReady: false, page: 1, pageSize: 25, source: 'workspace_compatibility' }) });
  const response = await handleWorkspaceRoute(request('invoices'), h);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.source, 'workspace_compatibility');
  assert.deepEqual(body.rows, [invoice]);
});

test('Worker does not page an unreconciled compatibility register with duplicate invoice numbers', async () => {
  const h = harness({
    workspace: { ...baseWorkspace(), workspaceData: { ...baseWorkspace().workspaceData, Invoices: [invoice, { ...invoice, id: 'invoice-2' }] } },
    listFinanceRegistry: async () => ({ rows: [], total: 0, projectionReady: false, page: 1, pageSize: 25, source: 'workspace_compatibility' }),
  });
  const response = await handleWorkspaceRoute(request('invoices'), h);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'FINANCE_REGISTRY_READ_UNAVAILABLE');
});
