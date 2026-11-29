import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261130140000_recruitos_owner_subscription_atomic.sql', import.meta.url), 'utf8');

test('owner subscription RPC locks tenant, membership and owner record before mutation', () => {
  assert.ok(migration.includes("to_regclass('public.workspace_memberships')"));
  assert.ok(migration.includes('pg_advisory_xact_lock'));
  assert.ok(migration.includes("role_key = 'owner' and status = 'active'"));
  assert.ok(migration.includes("store_key = 'users'"));
  assert.ok(migration.includes("member -> 'active' = 'true'::jsonb"));
  assert.ok(migration.includes("member -> 'isOwner' = 'true'::jsonb"));
  assert.ok(migration.indexOf('from public.agencies') < migration.indexOf('from public.workspace_memberships'));
});

test('owner subscription RPC writes settings and audit atomically and grants service role only', () => {
  assert.ok(migration.includes("p_action not in ('start_trial', 'switch_to_free', 'expire_trial')"));
  assert.ok(migration.includes('trial_already_used'));
  assert.ok(migration.includes('subscription_exists'));
  assert.ok(migration.includes("v_expected_action := 'expired'"));
  assert.ok(migration.includes("'status', 'expired'"));
  assert.ok(migration.includes("'currentPeriodEnd', v_subscription -> 'trialEndsAt'"));
  assert.ok(migration.includes("v_trial_end > v_now"));
  assert.ok(migration.includes("store_key = 'settings'"));
  assert.ok(migration.includes("store_key = 'audit-events'"));
  assert.ok(migration.includes('revoke all on function public.recruitos_owner_update_workspace_subscription'));
  assert.ok(migration.includes('grant execute on function public.recruitos_owner_update_workspace_subscription'));
  assert.ok(migration.includes('to service_role'));
});
