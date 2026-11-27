import test from 'node:test'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const migrationDirectory = fileURLToPath(new URL('../supabase/migrations/', import.meta.url))

test('Supabase migration files contain real line breaks, not escaped newline text', async () => {
  const entries = await readdir(migrationDirectory, { withFileTypes: true })
  const migrationFiles = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
  assert.ok(migrationFiles.length > 0, 'Supabase migrations must be present')

  for (const entry of migrationFiles) {
    const source = await readFile(join(migrationDirectory, entry.name), 'utf8')
    assert.equal(source.includes('\\n'), false, entry.name + ' contains a literal escaped newline sequence')
    assert.equal(source.endsWith('\n'), true, entry.name + ' must end with a newline')
  }
})


test('vendor invitation acceptance cannot convert an existing agency staff membership', async () => {
  const source = await readFile(join(migrationDirectory, '20261121261000_recruitos_vendor_invitation_foundation.sql'), 'utf8')
  const guard = source.indexOf("existing agency staff membership cannot be converted to vendor")
  const membershipWrite = source.indexOf("insert into public.platform_tenant_memberships")
  assert.ok(guard >= 0, 'vendor acceptance must reject an existing non-vendor membership')
  assert.ok(membershipWrite > guard, 'membership creation must occur only after the staff-membership guard')
  assert.match(source, /select \* into v_existing from public\.platform_tenant_memberships[\s\S]*?for update;/)
  assert.match(source, /if found and v_existing\.role_code <> 'vendor' then/)
  assert.match(source, /if p_app_user_id is null or p_email is null or lower\(trim\(p_email\)\)<>v_inv\.email then/)
  assert.match(source, /if found then[\s\S]*?update public\.platform_tenant_memberships[\s\S]*?else[\s\S]*?insert into public\.platform_tenant_memberships[\s\S]*?end if;/)
  assert.doesNotMatch(source, /on conflict\s*\(tenant_id,app_user_id\)\s*do update/)
})

test('durable tenant session migration stores only digests and restricts RPC access', async () => {
  const source = await readFile(join(migrationDirectory, '20261121220000_recruitos_tenant_sessions.sql'), 'utf8')
  assert.match(source, /token_digest text not null check \(token_digest ~ '\^\[a-f0-9\]\{64\}\$'\)/)
  assert.match(source, /revoke all on public\.platform_tenant_sessions from public, anon, authenticated;/)
  assert.match(source, /grant execute on function public\.recruitos_upsert_tenant_session[\s\S]*?to service_role;/)
  assert.match(source, /grant execute on function public\.recruitos_revoke_tenant_session[\s\S]*?to service_role;/)
  assert.match(source, /grant execute on function public\.recruitos_revoke_tenant_user_sessions[\s\S]*?to service_role;/)
})


test('durable tenant session RPCs require active tenant membership under a hardened search path', async () => {
  const source = await readFile(join(migrationDirectory, '20261121266000_recruitos_tenant_session_membership_guard.sql'), 'utf8')
  const upsertStart = source.indexOf('create or replace function public.recruitos_upsert_tenant_session')
  const revokeOneStart = source.indexOf('create or replace function public.recruitos_revoke_tenant_session')
  const revokeUserStart = source.indexOf('create or replace function public.recruitos_revoke_tenant_user_sessions')
  const upsert = source.slice(upsertStart, revokeOneStart)
  const revokeOne = source.slice(revokeOneStart, revokeUserStart)
  const revokeUser = source.slice(revokeUserStart)

  assert.ok(upsertStart >= 0 && revokeOneStart > upsertStart && revokeUserStart > revokeOneStart)
  assert.equal((source.match(/set search_path = pg_catalog, pg_temp/gi) || []).length, 3)
  assert.match(upsert, /not isfinite\(p_expires_at\)/)
  assert.match(upsert, /p_expires_at <= statement_timestamp\(\)/)
  assert.match(upsert, /from public\.platform_tenants as t[\s\S]*?t\.status = 'active'[\s\S]*?for share;/)
  assert.match(upsert, /from public\.platform_tenant_memberships as m[\s\S]*?m\.status = 'active'[\s\S]*?for share;/)
  const lockPositions = [...upsert.matchAll(/^\s+for share;$/gim)].map((match) => match.index)
  const sessionInsert = upsert.indexOf('insert into public.platform_tenant_sessions')
  assert.equal(lockPositions.length, 2)
  assert.ok(lockPositions[0] < lockPositions[1] && sessionInsert > lockPositions[1])
  assert.match(upsert, /where existing\.app_user_id = excluded\.app_user_id/)
  assert.match(upsert, /get diagnostics v_rows = row_count/)
  assert.match(revokeOne, /where s\.tenant_id = p_tenant_id[\s\S]*?and s\.token_digest = p_token_digest/)
  assert.match(revokeUser, /where s\.tenant_id = p_tenant_id[\s\S]*?and s\.app_user_id = p_app_user_id/)
  assert.match(source, /revoke all on function public\.recruitos_upsert_tenant_session[\s\S]*?from public, anon, authenticated;/)
  assert.match(source, /grant execute on function public\.recruitos_upsert_tenant_session[\s\S]*?to service_role;/)
})

test('tenant session RPC postflight is read-only and verifies catalog security contracts', async () => {
  const source = await readFile(join(migrationDirectory, '../verification/tenant_session_rpc_postflight.sql'), 'utf8')
  assert.match(source, /join pg_proc/)
  assert.match(source, /join pg_roles/)
  assert.match(source, /has_function_privilege/)
  assert.match(source, /search_path=pg_catalog, pg_temp/)
  assert.match(source, /aclexplode\(coalesce\(p\.proacl/)
  assert.match(source, /public_execute_denied/)
  assert.match(source, /expected_scope_guard_present/)
  assert.match(source, /recruitos_upsert_tenant_session/)
  assert.match(source, /recruitos_revoke_tenant_session/)
  assert.match(source, /recruitos_revoke_tenant_user_sessions/)
  assert.doesNotMatch(source, /^\s*(?:insert|update|delete|alter|create|drop|grant|revoke|call|do)\b/im)
})

test('membership sync SECURITY DEFINER RPC uses a pinned search path and tenant-first row locks', async () => {
  const source = await readFile(join(migrationDirectory, '20261127080000_recruitos_membership_sync_search_path_hardening.sql'), 'utf8')
  const tenantRead = source.indexOf('from public.platform_tenants as t')
  const tenantLock = source.indexOf('for update', tenantRead)
  const membershipRead = source.indexOf('from public.platform_tenant_memberships as m')
  const membershipLock = source.indexOf('for update', membershipRead)
  const membershipInsert = source.indexOf('insert into public.platform_tenant_memberships as current_membership')

  assert.equal((source.match(/set search_path = pg_catalog, pg_temp/gi) || []).length, 1)
  assert.doesNotMatch(source, /set search_path = public/i)
  assert.ok(tenantRead >= 0 && tenantLock > tenantRead)
  assert.ok(membershipRead > tenantLock && membershipLock > membershipRead)
  assert.ok(membershipInsert > membershipLock)
  assert.match(source, /p_tenant_id is null[\s\S]*?p_app_user_id is null/)
  assert.match(source, /p_status not in \('active', 'disabled'\)/)
  assert.ok(source.includes(String.raw`p_email !~ '^\S+@\S+\.\S+$'`))
  assert.match(source, /p_role_code not in \('owner', 'admin', 'recruiter', 'viewer'\)/)
  assert.match(source, /v_active_count \+ v_pending_invites >= v_plan\.seat_limit/)
  assert.match(source, /public\.platform_tenant_invitations/)
  assert.match(source, /pg_catalog\.(?:lower|btrim|now)/)
  assert.match(source, /revoke all on function public\.recruitos_sync_tenant_membership[\s\S]*?from public, anon, authenticated;/)
  assert.match(source, /grant execute on function public\.recruitos_sync_tenant_membership[\s\S]*?to service_role;/)
})

test('membership sync RPC postflight is catalog-only and checks lock order and grants', async () => {
  const source = await readFile(join(migrationDirectory, '../verification/tenant_membership_sync_rpc_postflight.sql'), 'utf8')
  assert.match(source, /to_regprocedure\('public\.recruitos_sync_tenant_membership/)
  assert.match(source, /join pg_proc/)
  assert.match(source, /join pg_roles/)
  assert.match(source, /has_function_privilege/)
  assert.match(source, /fixed_search_path/)
  assert.match(source, /tenant_first_lock_and_seat_guard_present/)
  assert.match(source, /public_execute_denied/)
  assert.doesNotMatch(source, /^\s*(?:insert|update|delete|alter|create|drop|grant|revoke|call|do)\b/im)
})
