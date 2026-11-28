import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTenantStoreRepository } from './tenantStore.js';

const TENANT = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const ACTOR = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const ROLE = 'owner';
const event = {
  id: 'a1c5e3d0-5b2a-4d4e-8f10-112233445566',
  actorId: ACTOR,
  actorName: 'Workspace owner',
  action: 'updated',
  entityType: 'Client',
  entityId: 'client-1',
  changedFields: ['name'],
  at: '2026-11-28T02:00:00.000Z',
};
const config = {
  supabaseUrl: 'https://smabksaqfsnycavanyyv.supabase.co',
  serviceRoleKey: 'test-service-role-secret',
  tenantId: TENANT,
};
function repository(fetchImpl) {
  return createTenantStoreRepository({ ...config, fetchImpl });
}

test('workspace RPC adapter sends the immutable tenant, actor role, expected snapshot and audit events', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = { url: new URL(url), init, body: JSON.parse(init.body) };
    return Response.json({ saved: true, changed: true });
  });
  const expected = { clients: [{ id: 'client-1', name: 'Before' }] };
  const next = { clients: [{ id: 'client-1', name: 'After' }] };
  assert.deepEqual(await repo.replaceWorkspaceWithAudit(expected, next, [event], ACTOR, ROLE), {
    saved: true, reason: null, changed: true,
  });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_replace_workspace_with_audit');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.apikey, config.serviceRoleKey);
  assert.equal(captured.init.headers.Authorization, 'Bearer ' + config.serviceRoleKey);
  assert.equal(captured.body.p_tenant_id, TENANT);
  assert.equal(captured.body.p_actor_id, ACTOR);
  assert.equal(captured.body.p_actor_role_id, ROLE);
  assert.deepEqual(captured.body.p_expected_workspace, expected);
  assert.deepEqual(captured.body.p_workspace, next);
  assert.deepEqual(captured.body.p_audit_events, [event]);
});

test('workspace RPC adapter supports initialization from an absent workspace snapshot', async () => {
  let captured;
  const repo = repository(async (url, init) => {
    captured = JSON.parse(init.body);
    return Response.json({ saved: true, changed: true });
  });
  assert.equal((await repo.replaceWorkspaceWithAudit(null, { clients: [] }, [event], ACTOR, ROLE)).saved, true);
  assert.equal(captured.p_expected_workspace, null);
});

test('workspace RPC adapter maps optimistic conflicts without a fallback write', async () => {
  const repo = repository(async () => Response.json({ saved: false, reason: 'conflict' }));
  assert.deepEqual(await repo.replaceWorkspaceWithAudit({}, { clients: [] }, [event], ACTOR, ROLE), {
    saved: false, reason: 'conflict', changed: false,
  });
});

test('workspace RPC adapter rejects malformed tenant actor role or audit payload before network access', async () => {
  let calls = 0;
  const repo = repository(async () => { calls += 1; return Response.json({ saved: true }); });
  await assert.rejects(repo.replaceWorkspaceWithAudit([], {}, [event], ACTOR, ROLE), /payload is invalid/);
  await assert.rejects(repo.replaceWorkspaceWithAudit({}, {}, [event], 'not-a-uuid', ROLE), /payload is invalid/);
  await assert.rejects(repo.replaceWorkspaceWithAudit({}, {}, [event], ACTOR, ''), /payload is invalid/);
  await assert.rejects(repo.replaceWorkspaceWithAudit({}, {}, [{ ...event, actorId: 'another-user' }], ACTOR, ROLE), /payload is invalid/);
  await assert.rejects(repo.replaceWorkspaceWithAudit({}, {}, new Array(5001).fill(event), ACTOR, ROLE), /payload is invalid/);
  assert.equal(calls, 0);
});

test('workspace RPC adapter rejects unexpected database responses', async () => {
  const repo = repository(async () => Response.json({ ok: true }));
  await assert.rejects(repo.replaceWorkspaceWithAudit({}, { clients: [] }, [event], ACTOR, ROLE), /unexpected result/);
});

const migration = await readFile(
  new URL('../supabase/migrations/20261128140000_recruitos_atomic_workspace_store_audit.sql', import.meta.url),
  'utf8',
);
const routes = await readFile(new URL('./workspaceRoutes.js', import.meta.url), 'utf8');

test('workspace migration defines one SECURITY DEFINER RPC with a pinned path and service-role-only grant', () => {
  assert.equal((migration.match(/create or replace function public\.recruitos_replace_workspace_with_audit/gi) || []).length, 1);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.equal((migration.match(/\$function\$/g) || []).length, 2);
  assert.match(migration, /revoke all on function public\.recruitos_replace_workspace_with_audit[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_replace_workspace_with_audit[\s\S]*?to service_role/i);
});

test('workspace migration serializes tenant membership, active user, role and snapshot checks before writes', () => {
  assert.match(migration, /from public\.agencies where id = p_tenant_id for update/i);
  assert.match(migration, /from public\.workspace_memberships[\s\S]*?status = 'active'[\s\S]*?for share/i);
  assert.match(migration, /store_key = 'users'[\s\S]*?for update/i);
  assert.match(migration, /member\.value->'active' = 'true'::jsonb/i);
  assert.match(migration, /store_key = 'roles'[\s\S]*?for share/i);
  assert.match(migration, /store_key = 'workspace'[\s\S]*?for update/i);
  assert.match(migration, /v_current_workspace is distinct from v_expected_workspace/i);
});

test('workspace migration rechecks role permissions for each audited entity and owner-only workspace metadata', () => {
  for (const [entity, module] of [
    ['Client', 'Leads & CRM'], ['Requirement', 'Requirements'], ['Candidate', 'Candidates'],
    ['Interview', 'Interviews'], ['Agreement', 'Agreements'], ['Placement', 'Placements'],
    ['Invoice', 'Invoices'], ['Collection', 'Collections'], ['Recruiter', 'Recruiters'], ['Vendor', 'Vendors'],
  ]) {
    assert.ok(migration.includes("when '" + entity + "' then '" + module + "'"));
  }
  assert.match(migration, /not v_is_owner and \(not v_can_edit or not \(v_role_modules \? v_module\)\)/i);
  assert.match(migration, /v_entity_type = 'Workspace'[\s\S]*?if not v_is_owner/i);
});

test('workspace migration validates audit actors, timestamps, fields and duplicate event IDs', () => {
  assert.match(migration, /lower\(coalesce\(v_event->>'actorId', ''\)\) <> p_actor_id::text/i);
  assert.match(migration, /v_event->>'at'[\s\S]*?\[\.\]\[0-9\]\{3\}Z/i);
  assert.match(migration, /workspace audit event IDs must be unique/i);
  assert.match(migration, /workspace audit event ID already exists/i);
});

test('workspace migration upserts the workspace and audit stores in the same RPC transaction', () => {
  assert.match(migration, /values \(p_tenant_id, 'workspace', p_workspace/i);
  assert.match(migration, /values \(p_tenant_id, 'audit-events', v_current_audit \|\| p_audit_events/i);
  assert.equal((migration.match(/insert into public\.workspace_stores/g) || []).length, 2);
});

test('generic workspace route never performs a separate workspace or audit store write', () => {
  assert.doesNotMatch(routes, /persistAudit\(/);
  assert.doesNotMatch(routes, /stores\.writeStore\('workspace'/);
  assert.match(routes, /replaceWorkspaceWithAudit/);
  assert.match(routes, /WORKSPACE_PERSISTENCE_UNAVAILABLE/);
  assert.match(routes, /WORKSPACE_CONFLICT/);
});
