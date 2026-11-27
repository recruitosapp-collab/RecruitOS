import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'

const root = process.cwd()
const [migration, postflight, runtimeTest, packageJson] = await Promise.all([
  readFile(join(root, 'supabase/migrations/20261127081000_recruitos_membership_disable_revokes_sessions.sql'), 'utf8'),
  readFile(join(root, 'supabase/verification/tenant_membership_session_revocation_postflight.sql'), 'utf8'),
  readFile(join(root, 'supabase/tests/tenant_membership_session_revocation.sql'), 'utf8'),
  readFile(join(root, 'package.json'), 'utf8'),
])

test('membership sync remains a service-role-only SECURITY DEFINER with a pinned search path', () => {
  assert.match(migration, /language plpgsql\s+security definer\s+set search_path = pg_catalog, pg_temp/i)
  assert.doesNotMatch(migration, /set search_path = public/i)
  assert.match(migration, /revoke all on function public\.recruitos_sync_tenant_membership[\s\S]*?from public, anon, authenticated;/i)
  assert.match(migration, /grant execute on function public\.recruitos_sync_tenant_membership[\s\S]*?to service_role;/i)
})

test('membership disable revokes only sessions for the same tenant and app user', () => {
  const membershipWrite = migration.indexOf('insert into public.platform_tenant_memberships as current_membership')
  const disableGuard = migration.indexOf("if p_status = 'disabled' then")
  const sessionDelete = migration.indexOf('delete from public.platform_tenant_sessions as s')
  const returnQuery = migration.indexOf('return query')

  assert.ok(membershipWrite >= 0 && disableGuard > membershipWrite)
  assert.ok(sessionDelete > disableGuard && returnQuery > sessionDelete)
  assert.match(migration, /where s\.tenant_id = p_tenant_id\s+and s\.app_user_id = p_app_user_id/)
  assert.match(migration, /p_status not in \('active', 'disabled'\)/)
})

test('membership and session operations preserve tenant-first lock ordering and seat limits', () => {
  const tenantRead = migration.indexOf('from public.platform_tenants as t')
  const tenantLock = migration.indexOf('for update', tenantRead)
  const membershipRead = migration.indexOf('from public.platform_tenant_memberships as m')
  const membershipLock = migration.indexOf('for update', membershipRead)
  const membershipWrite = migration.indexOf('insert into public.platform_tenant_memberships as current_membership')

  assert.ok(tenantRead >= 0 && tenantLock > tenantRead)
  assert.ok(membershipRead > tenantLock && membershipLock > membershipRead)
  assert.ok(membershipWrite > membershipLock)
  assert.match(migration, /v_active_count \+ v_pending_invites >= v_plan\.seat_limit/)
  assert.match(migration, /public\.platform_tenant_invitations/)
})

test('catalog postflight is read-only and verifies the atomic tenant-scoped revocation contract', () => {
  assert.match(postflight, /to_regprocedure\('public\.recruitos_sync_tenant_membership/)
  assert.match(postflight, /search_path=pg_catalog, pg_temp/)
  assert.match(postflight, /security_definer/)
  assert.match(postflight, /public_execute_denied/)
  assert.match(postflight, /anon_execute_denied/)
  assert.match(postflight, /authenticated_execute_denied/)
  assert.match(postflight, /service_role_execute_granted/)
  assert.match(postflight, /disabled_membership_revokes_only_its_tenant_user_sessions/)
  assert.doesNotMatch(postflight, /^\s*(?:insert|update|delete|alter|create|drop|grant|revoke|call|do)\b/im)
})

test('rollback-only PostgreSQL test proves tenant A disable preserves tenant B session', () => {
  assert.match(runtimeTest, /^\s*begin;/i)
  assert.match(runtimeTest, /v_tenant_a uuid/)
  assert.match(runtimeTest, /v_tenant_b uuid/)
  assert.match(runtimeTest, /v_user_id uuid/)
  assert.match(runtimeTest, /recruitos_upsert_tenant_session\(\s*v_tenant_a/)
  assert.match(runtimeTest, /recruitos_upsert_tenant_session\(\s*v_tenant_b/)
  assert.match(runtimeTest, /v_tenant_a, v_user_id, v_email, 'recruiter', 'disabled'/)
  assert.match(runtimeTest, /Tenant A disable incorrectly removed Tenant B session/)
  assert.match(runtimeTest, /Tenant A disable did not revoke its durable sessions/)
  assert.match(runtimeTest, /^\s*rollback;\s*$/im)
  assert.doesNotMatch(runtimeTest, /^\s*commit;/im)
})

test('new regression test is included by the repository Node test script', () => {
  const manifest = JSON.parse(packageJson)
  assert.equal(manifest.scripts.test, 'node --test server/*.test.js')
})
