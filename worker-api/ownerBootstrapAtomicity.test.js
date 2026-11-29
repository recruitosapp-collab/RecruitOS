import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261128150000_recruitos_atomic_owner_setup_audit.sql', import.meta.url), 'utf8')

test('owner bootstrap migration writes user, membership, session and audit inside one transaction function', () => {
  assert.match(migration, /create or replace function public\.recruitos_bootstrap_workspace_owner_with_audit\(\s*p_tenant_id uuid,\s*p_user jsonb,\s*p_audit_event jsonb,\s*p_session jsonb\s*\)/)
  assert.match(migration, /perform 1 from public\.agencies where id = p_tenant_id for update/)
  assert.match(migration, /select payload into v_users from public\.workspace_stores[\s\S]*?store_key = 'users' for update/)
  assert.match(migration, /select payload into v_audit_events from public\.workspace_stores[\s\S]*?store_key = 'audit-events' for update/)
  assert.match(migration, /insert into public\.workspace_stores[\s\S]*?'users'/)
  assert.match(migration, /insert into public\.workspace_memberships/)
  assert.match(migration, /insert into public\.recruitos_sessions[\s\S]*?p_session->>'token_hash'/)
  assert.match(migration, /insert into public\.workspace_stores[\s\S]*?'audit-events'/)
})

test('owner bootstrap migration rejects non-boolean owner flags, mismatched audit actors and invalid sessions', () => {
  assert.match(migration, /jsonb_typeof\(p_user->'isOwner'\) is distinct from 'boolean'/)
  assert.match(migration, /jsonb_typeof\(p_user->'active'\) is distinct from 'boolean'/)
  assert.match(migration, /p_audit_event->>'actorId' is distinct from v_user_id::text/)
  assert.match(migration, /p_audit_event->>'entityId' is distinct from v_user_id::text/)
  assert.match(migration, /p_audit_event->'changedFields' is distinct from '\["account","owner_role"\]'::jsonb/)
  assert.match(migration, /jsonb_typeof\(p_session\) is distinct from 'object'/)
  assert.match(migration, /p_session->>'expires_at'/)
})

test('owner bootstrap accepts ordinary dotted email domains in SQL validation', () => {
  assert.ok(migration.includes("v_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+
  assert.match(migration, /set search_path = pg_catalog, pg_temp/)
  assert.match(migration, /revoke all on function public\.recruitos_bootstrap_workspace_owner_with_audit\(uuid, jsonb, jsonb, jsonb\) from public, anon, authenticated/)
  assert.match(migration, /grant execute on function public\.recruitos_bootstrap_workspace_owner_with_audit\(uuid, jsonb, jsonb, jsonb\) to service_role/)
})
"))
  assert.equal((migration.match(/v_email !~/g) || []).length, 1)
})

test('owner bootstrap RPC is search-path pinned and service-role only', () => {
  assert.match(migration, /set search_path = pg_catalog, pg_temp/)
  assert.match(migration, /revoke all on function public\.recruitos_bootstrap_workspace_owner_with_audit\(uuid, jsonb, jsonb, jsonb\) from public, anon, authenticated/)
  assert.match(migration, /grant execute on function public\.recruitos_bootstrap_workspace_owner_with_audit\(uuid, jsonb, jsonb, jsonb\) to service_role/)
})
