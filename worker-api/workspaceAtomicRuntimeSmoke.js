import { handleWorkspaceRoute } from './workspaceRoutes.js';

const OWNER_ID = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const SESSION_TOKEN = 'recruitos-workspace-atomic-smoke-session';
const modules = [
  'Dashboard', 'Leads & CRM', 'Requirements', 'Candidates', 'Interviews',
  'Agreements', 'Placements', 'Invoices', 'Collections', 'Recruiters', 'Vendors',
];
const owner = {
  id: OWNER_ID, name: 'Synthetic Workspace Owner', email: 'owner@recruitos.invalid',
  roleId: 'owner', isOwner: true, active: true,
};
const roles = [{
  id: 'owner', name: 'Agency Owner', modules, canEdit: true, canManageTeam: true,
}];
function baseWorkspace() {
  return {
    clients: [{ id: 'client-1', name: 'Client One' }],
    requirements: [{ id: 'job-1', status: 'Open' }],
    candidates: [{ id: 'candidate-1', name: 'Candidate One' }],
    interviews: [],
    workspaceData: {
      Agreements: [], Placements: [], Invoices: [], Collections: [], Recruiters: [], Vendors: [],
    },
  };
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function makeHarness({ adapter = 'success', workspace = baseWorkspace() } = {}) {
  const data = { users: [owner], roles, workspace: structuredClone(workspace), settings: {}, 'audit-events': [] };
  const writes = [];
  const calls = [];
  const stores = {
    async readStore(key) { return data[key] == null ? null : structuredClone(data[key]); },
    async writeStore(key, value) { writes.push(key); data[key] = structuredClone(value); },
  };
  if (adapter !== 'missing') {
    stores.replaceWorkspaceWithAudit = async (expected, next, events, actorId, actorRoleId) => {
      calls.push({ expected, next, events, actorId, actorRoleId });
      if (adapter === 'throw') throw new Error('synthetic database failure');
      if (adapter === 'conflict') return { saved: false, reason: 'conflict' };
      if (JSON.stringify(data.workspace ?? null) !== JSON.stringify(expected ?? null)) return { saved: false, reason: 'conflict' };
      data.workspace = structuredClone(next);
      if (events.length) data['audit-events'] = [...data['audit-events'], ...structuredClone(events)];
      return { saved: true, reason: null, changed: true };
    };
  }
  const sessions = {
    async get(token) {
      if (token !== SESSION_TOKEN) return null;
      return { userId: OWNER_ID, expiresAt: Date.now() + 60_000 };
    },
    async revoke() {},
  };
  return { data, writes, calls, stores, sessions };
}
async function put(harness, workspace) {
  return handleWorkspaceRoute(new Request('https://recruitos-preview.invalid/api/workspace', {
    method: 'PUT',
    headers: { Cookie: 'recruitos_session=' + SESSION_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace }),
  }), { sessions: harness.sessions, stores: harness.stores, now: () => Date.now() });
}
export async function runWorkspaceAtomicSmoke() {
  const results = [];
  const success = makeHarness();
  const updated = baseWorkspace();
  updated.clients[0].name = 'Client One Updated';
  const successResponse = await put(success, updated);
  assert(successResponse.status === 200, 'atomic workspace update did not return HTTP 200');
  assert(success.calls.length === 1 && success.calls[0].events.length === 1, 'workspace and audit did not use one atomic adapter call');
  assert(success.calls[0].actorId === OWNER_ID && success.calls[0].actorRoleId === 'owner', 'actor/role binding was not preserved');
  assert(success.data.workspace.clients[0].name === 'Client One Updated', 'workspace snapshot was not saved');
  assert(success.data['audit-events'].length === 1, 'audit event was not appended');
  assert(success.writes.length === 0, 'non-atomic store write was used');
  results.push({ name: 'workspace_and_audit_commit_together', status: 'passed', httpStatus: successResponse.status });

  const missing = makeHarness({ adapter: 'missing' });
  const missingBefore = structuredClone(missing.data.workspace);
  const missingResponse = await put(missing, updated);
  assert(missingResponse.status === 503, 'missing atomic adapter did not fail closed');
  assert(JSON.stringify(missing.data.workspace) === JSON.stringify(missingBefore), 'missing adapter changed workspace');
  assert(missing.writes.length === 0, 'missing adapter fell back to a separate write');
  results.push({ name: 'missing_atomic_adapter_fails_closed', status: 'passed', httpStatus: missingResponse.status });

  const conflict = makeHarness({ adapter: 'conflict' });
  const conflictBefore = structuredClone(conflict.data.workspace);
  const conflictResponse = await put(conflict, updated);
  assert(conflictResponse.status === 409, 'optimistic conflict did not return HTTP 409');
  assert(JSON.stringify(conflict.data.workspace) === JSON.stringify(conflictBefore), 'conflict overwrote workspace');
  assert(conflict.writes.length === 0, 'conflict used a non-atomic write');
  results.push({ name: 'optimistic_conflict_preserves_latest_workspace', status: 'passed', httpStatus: conflictResponse.status });

  const failed = makeHarness({ adapter: 'throw' });
  const failedBefore = structuredClone(failed.data.workspace);
  const failedResponse = await put(failed, updated);
  assert(failedResponse.status === 503, 'RPC failure did not return HTTP 503');
  assert(JSON.stringify(failed.data.workspace) === JSON.stringify(failedBefore), 'failed RPC changed workspace');
  assert(failed.writes.length === 0, 'failed RPC fell back to a separate write');
  results.push({ name: 'rpc_failure_fails_closed_without_partial_write', status: 'passed', httpStatus: failedResponse.status });

  const noOp = makeHarness();
  const noOpResponse = await put(noOp, baseWorkspace());
  assert(noOpResponse.status === 200, 'no-op workspace update failed');
  assert(noOp.calls.length === 1 && noOp.calls[0].events.length === 0, 'no-op did not use the atomic compare-and-swap adapter');
  assert(noOp.data['audit-events'].length === 0, 'no-op appended an audit event');
  results.push({ name: 'no_op_uses_atomic_compare_and_swap_without_audit', status: 'passed', httpStatus: noOpResponse.status });

  const origin = makeHarness();
  const originResponse = await handleWorkspaceRoute(new Request('https://recruitos-preview.invalid/api/workspace', {
    method: 'PUT',
    headers: { Cookie: 'recruitos_session=' + SESSION_TOKEN, Origin: 'https://attacker.invalid', 'Content-Type': 'application/json' },
    body: JSON.stringify({ workspace: updated }),
  }), { sessions: origin.sessions, stores: origin.stores });
  assert(originResponse.status === 403 && origin.calls.length === 0, 'cross-origin workspace write was not rejected before persistence');
  results.push({ name: 'cross_origin_write_rejected_before_persistence', status: 'passed', httpStatus: originResponse.status });

  return { ok: true, scenarioCount: results.length, results };
}
export default {
  async fetch(request) {
    if (new URL(request.url).pathname !== '/__smoke') return new Response('Not found', { status: 404 });
    try {
      const result = await runWorkspaceAtomicSmoke();
      return Response.json({ event: 'RECRUITOS_WORKSPACE_ATOMIC_SMOKE', ...result });
    } catch (error) {
      return Response.json({ ok: false, error: String(error?.message || error) }, { status: 500 });
    }
  },
  async scheduled(_controller, _env, ctx) {
    ctx.waitUntil(runWorkspaceAtomicSmoke().then((result) => console.log(JSON.stringify({
      event: 'RECRUITOS_WORKSPACE_ATOMIC_SMOKE',
      ...result,
    }))).catch((error) => console.error('RECRUITOS_WORKSPACE_ATOMIC_SMOKE_FAILED', String(error?.message || error))));
  },
};
