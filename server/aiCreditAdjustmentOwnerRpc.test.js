import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261130110000_recruitos_ai_credit_adjust_owner_atomic.sql', import.meta.url), 'utf8');

test('owner AI credit adjustment migration has dependency preflight and transaction-level owner locking', () => {
  assert.match(migration, /to_regclass\('public\.ai_credit_ledger'\)/);
  assert.match(migration, /to_regprocedure\('public\.recruitos_assert_subscription_owner\(uuid,text\)'\)/);
  assert.match(migration, /security definer[\s\S]*set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /pg_advisory_xact_lock[\s\S]*recruitos_assert_subscription_owner/);
});

test('owner AI credit adjustment is tenant-bound, idempotent and rejects mismatched retries', () => {
  assert.match(migration, /on conflict \(tenant_id, idempotency_key\) do nothing/i);
  assert.match(migration, /v_entry\.entry_type <> 'admin_adjustment'/);
  assert.match(migration, /v_entry\.bucket <> 'admin'/);
  assert.match(migration, /v_entry\.credits_delta <> p_credits_delta/);
  assert.match(migration, /v_entry\.reason is distinct from v_reason/);
  assert.match(migration, /v_entry\.actor_id is distinct from p_actor_id/);
});

test('negative admin adjustments cannot overdraw the tenant admin credit bucket', () => {
  assert.match(migration, /sum\(credits_delta\)[\s\S]*bucket = 'admin'/);
  assert.match(migration, /v_admin_balance < 0/);
  assert.match(migration, /using errcode = '23514'/);
});

test('migration grants execution only to service_role and does not change RLS policies', () => {
  assert.match(migration, /revoke all[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant execute[\s\S]*to service_role/i);
  assert.doesNotMatch(migration, /\b(create|alter|drop) policy\b/i);
  assert.doesNotMatch(migration, /enable row level security/i);
});
