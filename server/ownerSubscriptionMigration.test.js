import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261130140000_recruitos_owner_subscription_atomic.sql', import.meta.url), 'utf8');

test('owner subscription RPC locks the tenant, membership and owner record before mutation', () => {
  assert.match(migration, /to_regclass\('public\.workspace_memberships'\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /from public\.agencies[\s\S]*?for update/i);
  assert.match(migration, /from public\.workspace_memberships[\s\S]*?role_key = 'owner'[\s\S]*?status = 'active'[\s\S]*?for share/i);
  assert.match(migration, /from public\.workspace_stores[\s\S]*?store_key = 'users'[\s\S]*?for update/i);
  assert.match(migration, /member -> 'active' = 'true'::jsonb/);
  assert.match(migration, /member -> 'isOwner' = 'true'::jsonb/);
});

test('owner subscription RPC writes settings and audit atomically and grants service role only', () => {
  assert.match(migration, /p_action not in \('start_trial', 'switch_to_free'\)/);
  assert.match(migration, /trial_already_used/);
  assert.match(migration, /subscription_exists/);
  assert.match(migration, /insert into public\.workspace_stores[\s\S]*?store_key, payload[\s\S]*?audit-events/i);
  assert.match(migration, /revoke all on function public\.recruitos_owner_update_workspace_subscription/);
  assert.match(migration, /grant execute on function public\.recruitos_owner_update_workspace_subscription[\s\S]*?to service_role/i);
});
