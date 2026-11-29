import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261129199000_recruitos_subscription_owner_role_guard.sql', import.meta.url), 'utf8');

test('subscription and billing owner assertion requires an active owner-role membership', () => {
  const start = sql.indexOf('create or replace function public.recruitos_assert_subscription_owner');
  const end = sql.indexOf('\n$$;', start);
  assert.ok(start >= 0 && end > start);
  const body = sql.slice(start, end);
  assert.match(body, /workspace_memberships[\s\S]*?tenant_id = p_tenant_id[\s\S]*?user_id = p_actor_id[\s\S]*?status = 'active'[\s\S]*?role_key = 'owner'[\s\S]*?for share/i);
});

test('legacy owner snapshot must belong to the same tenant and actor and remain active', () => {
  const start = sql.indexOf('create or replace function public.recruitos_assert_subscription_owner');
  const end = sql.indexOf('\n$$;', start);
  const body = sql.slice(start, end);
  assert.match(body, /ws\.tenant_id = p_tenant_id[\s\S]*?ws\.store_key = 'users'[\s\S]*?u->>'id' = p_actor_id[\s\S]*?u->>'isOwner' = 'true'[\s\S]*?u->>'active' = 'true'/i);
});

test('migration is additive, preserves the existing RPC signature and grants only service-role execution', () => {
  assert.match(sql, /to_regprocedure\('public\.recruitos_assert_subscription_owner\(uuid,text\)'\)/i);
  assert.match(sql, /revoke all on function public\.recruitos_assert_subscription_owner\(uuid,text\) from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.recruitos_assert_subscription_owner\(uuid,text\) to service_role/i);
  const preflight = sql.slice(0, sql.indexOf('create or replace function public.recruitos_assert_subscription_owner'));
  assert.doesNotMatch(preflight, /\b(insert into|update public\.|delete from public\.)/i);
});

test('the migration locks the active membership row before privileged billing operations proceed', () => {
  const start = sql.indexOf('create or replace function public.recruitos_assert_subscription_owner');
  const end = sql.indexOf('\n$$;', start);
  const body = sql.slice(start, end);
  assert.match(body, /perform 1[\s\S]*from public\.workspace_memberships[\s\S]*for share/i);
  assert.match(body, /if not found then[\s\S]*Active workspace owner membership is required/i);
});

test('tenant and candidate consent mutations use the shared active owner-role assertion', () => {
  const start = sql.indexOf('create or replace function public.recruitos_set_ai_processing_consent');
  const end = sql.indexOf('\n$$;', start);
  assert.ok(start >= 0 && end > start);
  const body = sql.slice(start, end);
  assert.match(body, /pg_advisory_xact_lock/i);
  assert.match(body, /perform public\.recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id\)/i);
  assert.doesNotMatch(body, /workspace_memberships/i);
  assert.match(body, /p_scope = 'candidate'[\s\S]*?Candidate does not exist in this tenant workspace/i);
  assert.match(sql, /grant execute on function public\.recruitos_set_ai_processing_consent\(uuid,text,text,uuid,text,text,text,text,text,text\) to service_role/i);
});
