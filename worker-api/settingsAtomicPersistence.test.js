import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createTenantStoreRepository } from './tenantStore.js';

const TENANT = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const ACTOR = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const event = {
  id: 'a1c5e3d0-5b2a-4d4e-8f10-112233445566',
  actorId: ACTOR,
  actorName: 'Workspace owner',
  action: 'updated',
  entityType: 'Agency settings',
  entityId: 'main',
  changedFields: ['legalName'],
  at: '2026-11-28T02:00:00.000Z',
};

function makeRepository(fetchImpl) {
  return createTenantStoreRepository({
    supabaseUrl: 'https://smabksaqfsnycavanyyv.supabase.co',
    serviceRoleKey: 'test-service-role-secret',
    tenantId: TENANT,
    fetchImpl,
  });
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('settings RPC adapter sends the configured tenant, owner and full expected snapshot', async () => {
  const calls = [];
  const repository = makeRepository(async (url, init) => {
    calls.push({ url: String(url), init });
    return jsonResponse({ saved: true });
  });
  const expected = { legalName: 'RecruitOS', billing: { planId: 'growth' } };
  const next = { legalName: 'RecruitOS India', billing: { planId: 'growth' } };
  const result = await repository.replaceSettingsWithAudit(expected, next, [event]);

  assert.deepEqual(result, { saved: true, reason: null });
  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.equal(new URL(call.url).pathname, '/rest/v1/rpc/recruitos_replace_workspace_settings_with_audit');
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.headers.apikey, 'test-service-role-secret');
  assert.equal(call.init.headers.Authorization, 'Bearer test-service-role-secret');
  const body = JSON.parse(call.init.body);
  assert.equal(body.p_tenant_id, TENANT);
  assert.equal(body.p_actor_id, ACTOR);
  assert.deepEqual(body.p_expected_settings, expected);
  assert.deepEqual(body.p_settings, next);
  assert.deepEqual(body.p_audit_events, [event]);
});

test('settings RPC adapter reports an optimistic-concurrency conflict', async () => {
  const repository = makeRepository(async () => jsonResponse({ saved: false, reason: 'conflict' }));
  assert.deepEqual(
    await repository.replaceSettingsWithAudit({}, { legalName: 'Changed' }, [event]),
    { saved: false, reason: 'conflict' },
  );
});

test('settings RPC adapter rejects malformed audit actor IDs before making a request', async () => {
  let calls = 0;
  const repository = makeRepository(async () => { calls += 1; return jsonResponse({ saved: true }); });
  await assert.rejects(
    repository.replaceSettingsWithAudit({}, { legalName: 'Changed' }, [{ ...event, actorId: 'not-a-uuid' }]),
    /actor ID is invalid/,
  );
  assert.equal(calls, 0);
});

test('settings RPC adapter rejects invalid object and audit collection shapes', async () => {
  let calls = 0;
  const repository = makeRepository(async () => { calls += 1; return jsonResponse({ saved: true }); });
  await assert.rejects(repository.replaceSettingsWithAudit([], {}, [event]), /payload is invalid/);
  await assert.rejects(repository.replaceSettingsWithAudit({}, [], [event]), /payload is invalid/);
  await assert.rejects(repository.replaceSettingsWithAudit({}, {}, []), /payload is invalid/);
  assert.equal(calls, 0);
});

test('settings RPC adapter rejects an unexpected RPC response', async () => {
  const repository = makeRepository(async () => jsonResponse({ ok: true }));
  await assert.rejects(
    repository.replaceSettingsWithAudit({}, { legalName: 'Changed' }, [event]),
    /unexpected result/,
  );
});

const migration = await readFile(
  new URL('../supabase/migrations/20261128130000_recruitos_atomic_settings_store_audit.sql', import.meta.url),
  'utf8',
);

test('settings migration defines exactly one SECURITY DEFINER RPC with a pinned search path', () => {
  assert.equal((migration.match(/create or replace function public\.recruitos_replace_workspace_settings_with_audit/gi) || []).length, 1);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.equal((migration.match(/\$function\$/g) || []).length, 2);
});

test('settings migration locks the tenant and verifies active membership and owner before mutation', () => {
  assert.match(migration, /from public\.agencies where id = p_tenant_id for update/i);
  assert.match(migration, /from public\.workspace_memberships[\s\S]*?role_key = 'owner'[\s\S]*?status = 'active'[\s\S]*?for share/i);
  assert.match(migration, /store_key = 'users'[\s\S]*?for update/i);
  assert.match(migration, /member->'active' = 'true'::jsonb/i);
  assert.match(migration, /member->'isOwner' = 'true'::jsonb/i);
});

test('settings migration preserves every non-editable settings key', () => {
  assert.match(migration, /p_expected_settings - v_allowed_fields\) is distinct from \(p_settings - v_allowed_fields/i);
  assert.match(migration, /'workspace'.*'followUpReminder'/s);
});

test('settings migration validates changed fields against the exact audit event', () => {
  assert.match(migration, /v_event_fields is distinct from v_changed_fields_sorted/i);
  assert.match(migration, /entityType', ''\) <> 'Agency settings'/i);
  assert.match(migration, /jsonb_array_length\(v_event->'changedFields'\) <> cardinality\(v_changed_fields\)/i);
});

test('settings migration writes settings and audit in the same SECURITY DEFINER transaction', () => {
  assert.match(migration, /insert into public\.workspace_stores \(tenant_id, store_key, payload, updated_at\)[\s\S]*?values \(p_tenant_id, 'settings'/i);
  assert.match(migration, /values \(p_tenant_id, 'audit-events', v_current_audit \|\| p_audit_events/i);
  assert.match(migration, /on conflict \(tenant_id, store_key\) do update/i);
});

test('settings migration grants execution only to the service role', () => {
  assert.match(migration, /revoke all on function public\.recruitos_replace_workspace_settings_with_audit[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_replace_workspace_settings_with_audit[\s\S]*?to service_role/i);
});

test('settings migration rejects field removal and validates only changed allowlisted values', () => {
  assert.match(migration, /p_expected_settings \? field\.key and not \(p_settings \? field\.key\)/i);
  assert.match(migration, /p_expected_settings -> v_key\) is distinct from \(p_settings -> v_key/i);
});

const settingsRouteSource = await readFile(new URL('./settingsRoutes.js', import.meta.url), 'utf8');

test('settings route and database RPC use the same ordered allowlist', () => {
  const routeBlock = settingsRouteSource.match(/const SETTINGS_FIELDS = \[([\s\S]*?)\];/);
  const sqlBlock = migration.match(/v_allowed_fields text\[\] := array\[([\s\S]*?)\];/);
  assert.ok(routeBlock && sqlBlock);
  const values = (block) => [...block[1].matchAll(/'([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual(values(routeBlock), values(sqlBlock));
});
