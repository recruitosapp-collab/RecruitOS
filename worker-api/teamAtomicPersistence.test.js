import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTenantStoreRepository } from './tenantStore.js';

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
};
const actorId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const userId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
function event(entityType = 'User') {
  return {
    id: '8d2aa51c-c29c-4602-8d2c-60a19c482218', actorId, actorName: 'Workspace owner',
    action: 'created', entityType, entityId: entityType === 'Role' ? 'owner' : userId,
    changedFields: ['name'], at: '2026-11-28T00:00:00.000Z',
  };
}

test('user replacement RPC carries immutable tenant, expected state, next state and audit event', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), body: JSON.parse(init.body) }; return Response.json({ saved: true }); },
  });
  assert.deepEqual(await repository.replaceUsersWithAudit([], [{ id: userId }], [event()]), { saved: true, reason: null });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_replace_workspace_users_with_audit');
  assert.equal(captured.body.p_tenant_id, config.tenantId);
  assert.equal(captured.body.p_actor_id, actorId);
  assert.deepEqual(captured.body.p_expected_users, []);
  assert.deepEqual(captured.body.p_users, [{ id: userId }]);
  assert.deepEqual(captured.body.p_audit_events, [event()]);
});

test('role replacement RPC uses the same tenant and atomic audit contract', async () => {
  let captured;
  const repository = createTenantStoreRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), body: JSON.parse(init.body) }; return Response.json({ saved: true }); },
  });
  assert.deepEqual(await repository.replaceRolesWithAudit([], [{ id: 'owner', name: 'Owner' }], [event('Role')]), { saved: true, reason: null });
  assert.equal(captured.url.pathname, '/rest/v1/rpc/recruitos_replace_workspace_roles_with_audit');
  assert.equal(captured.body.p_tenant_id, config.tenantId);
  assert.equal(captured.body.p_actor_id, actorId);
  assert.deepEqual(captured.body.p_audit_events, [event('Role')]);
});

test('atomic team RPC methods reject malformed audit input before network access', async () => {
  let calls = 0;
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => { calls += 1; return Response.json({ saved: true }); } });
  await assert.rejects(repository.replaceUsersWithAudit([], [], [{ ...event(), actorId: 'not-a-uuid' }]), /audit actor ID is invalid/);
  await assert.rejects(repository.replaceRolesWithAudit([], [], []), /payload is invalid/);
  assert.equal(calls, 0);
});

test('atomic team RPC methods reject unexpected database responses', async () => {
  const repository = createTenantStoreRepository({ ...config, fetchImpl: async () => Response.json({ ok: true }) });
  await assert.rejects(repository.replaceUsersWithAudit([], [], [event()]), /unexpected result/);
  await assert.rejects(repository.replaceRolesWithAudit([], [], [event('Role')]), /unexpected result/);
});

const migration = await readFile(new URL('../supabase/migrations/20261128120000_recruitos_atomic_team_store_audit.sql', import.meta.url), 'utf8');
const membershipMigration = await readFile(new URL('../supabase/migrations/20261127100000_recruitos_worker_session_membership_guard.sql', import.meta.url), 'utf8');
const routes = await readFile(new URL('./teamReadRoutes.js', import.meta.url), 'utf8');

test('team migration defines exactly three SECURITY DEFINER functions with pinned search paths and service-role grants', () => {
  for (const name of ['recruitos_append_workspace_audit_events', 'recruitos_replace_workspace_users_with_audit', 'recruitos_replace_workspace_roles_with_audit']) {
    assert.equal((migration.match(new RegExp('create or replace function public\\.' + name + '\\b', 'g')) || []).length, 1);
    assert.match(migration, new RegExp('revoke all on function public\\.' + name));
  }
  assert.match(migration, /revoke all on function public\\.recruitos_append_workspace_audit_events\\(uuid, uuid, jsonb\\)[\\s\\S]*?from public, anon, authenticated, service_role/);
  for (const name of ['recruitos_replace_workspace_users_with_audit', 'recruitos_replace_workspace_roles_with_audit']) {
    assert.match(migration, new RegExp('grant execute on function public\\.' + name + '[\\s\\S]*?to service_role'));
  }
  assert.equal((migration.match(/set search_path = pg_catalog, pg_temp/g) || []).length, 4);
});

test('user RPC composes the existing membership update and database-triggered session revocation with audit append', () => {
  assert.match(migration, /public\.recruitos_replace_workspace_users\(p_tenant_id, p_expected_users, p_users\)/);
  assert.match(migration, /public\.recruitos_append_workspace_audit_events\(p_tenant_id, p_actor_id, p_audit_events\)/);
  assert.match(membershipMigration, /Membership suspension\/removal and session revocation commit or roll back together/);
  assert.match(membershipMigration, /delete from public\.recruitos_sessions/);
});

test('team routes do not split user/role writes from audit persistence', () => {
  assert.doesNotMatch(routes, /persistAudit\(/);
  assert.doesNotMatch(routes, /stores\.writeStore\('(roles|audit-events)'/);
  assert.match(routes, /replaceUsersWithAudit/);
  assert.match(routes, /replaceRolesWithAudit/);
});

test('role RPC uses optimistic comparison, verifies an active owner and validates module allowlists', () => {
  assert.match(migration, /v_current_roles is distinct from p_expected_roles/);
  assert.match(migration, /coalesce\(member->>'isOwner', 'false'\) = 'true'/);
  assert.match(migration, /jsonb_build_object\('saved', false, 'reason', 'conflict'\)/);
  assert.match(migration, /jsonb_array_elements\(role->'modules'\)/);
  assert.match(migration, /'AI Assistant', 'Settings'/);
  assert.match(migration, /canManageTeam/);
});
