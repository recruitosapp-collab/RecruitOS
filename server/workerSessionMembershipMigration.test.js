import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261127100000_recruitos_worker_session_membership_guard.sql', import.meta.url), 'utf8')

test('Worker session creation locks the configured tenant and requires active membership before insert', () => {
  assert.match(migration, /alter function public\.recruitos_bootstrap_workspace_owner\(uuid, jsonb\)[\s\S]*?set search_path = pg_catalog, public, pg_temp/)
  assert.match(migration, /alter function public\.recruitos_replace_workspace_users\(uuid, jsonb, jsonb\)[\s\S]*?set search_path = pg_catalog, public, pg_temp/)
  assert.match(migration, /insert into public\.workspace_memberships[\s\S]*?from public\.workspace_stores as stores[\s\S]*?jsonb_array_elements[\s\S]*?on conflict \(tenant_id, user_id\) do nothing/)
  assert.match(migration, /delete from public\.recruitos_sessions as sessions[\s\S]*?sessions\.tenant_id = memberships\.tenant_id[\s\S]*?sessions\.user_id::text = memberships\.user_id[\s\S]*?memberships\.status <> 'active'/)
  const start = migration.indexOf('create or replace function public.recruitos_create_worker_session')
  const end = migration.indexOf('$function$;', start)
  assert.ok(start >= 0 && end > start)
  const fn = migration.slice(start, end)
  const tenantLock = fn.indexOf('from public.agencies as a')
  const membershipLock = fn.indexOf('from public.workspace_memberships as m')
  const sessionInsert = fn.indexOf('insert into public.recruitos_sessions')
  assert.ok(tenantLock >= 0 && membershipLock > tenantLock && sessionInsert > membershipLock)
  assert.match(fn, /a\.id = p_tenant_id[\s\S]*?for share/)
  assert.match(fn, /m\.tenant_id = p_tenant_id[\s\S]*?m\.user_id = p_user_id::text[\s\S]*?m\.status = 'active'[\s\S]*?for share/)
  assert.match(fn, /p_token_hash !~ '\^\[a-f0-9\]\{64\}\$'/)
  assert.match(fn, /not isfinite\(p_expires_at\)/)
  assert.match(fn, /p_expires_at <= statement_timestamp\(\)/)
  assert.match(fn, /existing\.user_id = excluded\.user_id/)
  assert.match(migration, /set search_path = pg_catalog, pg_temp/)
  assert.match(migration, /revoke all on function public\.recruitos_create_worker_session[\s\S]*?from public, anon, authenticated/)
  assert.match(migration, /grant execute on function public\.recruitos_create_worker_session[\s\S]*?to service_role/)
})

test('membership suspension revokes sessions only within the matching tenant and user', () => {
  const start = migration.indexOf('create or replace function public.recruitos_revoke_worker_sessions_on_membership_disable')
  const end = migration.indexOf('$function$;', start)
  assert.ok(start >= 0 && end > start)
  const fn = migration.slice(start, end)
  assert.match(fn, /old\.status = 'active'[\s\S]*?new\.status <> 'active'/)
  assert.match(fn, /delete from public\.recruitos_sessions as s[\s\S]*?s\.tenant_id = new\.tenant_id[\s\S]*?s\.user_id = new\.user_id::uuid/)
  assert.match(migration, /after update of status on public\.workspace_memberships/)
  assert.match(migration, /when \(old\.status is distinct from new\.status\)/)
})
