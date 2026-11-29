import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261130130000_recruitos_platform_admin_subscription_atomic.sql', import.meta.url), 'utf8');

test('platform-admin subscription migration checks dependencies and serializes tenant writes', () => {
  assert.match(migration, /to_regclass\('public\.agencies'\)/);
  assert.match(migration, /to_regclass\('public\.platform_admins'\)/);
  assert.match(migration, /to_regclass\('public\.platform_admin_audit_events'\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /from public\.platform_admins[\s\S]*?status = 'active'[\s\S]*?for share/i);
  assert.match(migration, /from public\.agencies[\s\S]*?for update/i);
  assert.match(migration, /from public\.workspace_stores[\s\S]*?store_key = 'settings'[\s\S]*?for update/i);
});

test('platform-admin subscription migration validates transitions and records an audit atomically', () => {
  assert.match(migration, /p_action is null or p_action not in \('set_plan', 'extend_trial', 'end_trial'\)/);
  assert.match(migration, /p_plan_id is null or p_plan_id not in \('free', 'starter', 'growth', 'professional', 'enterprise'\)/);
  assert.match(migration, /p_trial_days < 1 or p_trial_days > 30/);
  assert.match(migration, /Only an active trial can be extended/);
  assert.match(migration, /Only an active trial can be ended/);
  assert.match(migration, /Only an unexpired trial can be extended/);
  assert.match(migration, /Only an unexpired trial can be ended/);
  assert.match(migration, /is distinct from 'trialing'/);
  assert.match(migration, /insert into public\.workspace_stores/);
  assert.match(migration, /insert into public\.platform_admin_audit_events/);
  assert.match(migration, /revoke all on function public\.recruitos_platform_admin_update_workspace_subscription/);
  assert.match(migration, /grant execute on function public\.recruitos_platform_admin_update_workspace_subscription[\s\S]*?to service_role/i);
});


test('platform-admin credit adjustment migration locks the ledger, enforces balance and records an idempotent audit', () => {
  assert.match(migration, /to_regclass\('public\\.ai_credit_ledger'\)/);
  assert.match(migration, /recruitos_platform_admin_adjust_workspace_ai_credits/);
  assert.match(migration, /pg_advisory_xact_lock\(pg_catalog\.hashtext\('ai-credit-ledger:'/);
  assert.match(migration, /from public\\.platform_admins[\\s\\S]*?status = 'active'[\\s\\S]*?for share/i);
  assert.match(migration, /Cannot remove more than the existing platform-admin granted credit balance/);
  assert.match(migration, /AI credit idempotency key was reused with different content/);
  assert.match(migration, /insert into public\\.platform_admin_audit_events[\\s\\S]*?adjust_workspace_ai_credits/i);
  assert.match(migration, /grant execute on function public\\.recruitos_platform_admin_adjust_workspace_ai_credits[\\s\\S]*?to service_role/i);
});
