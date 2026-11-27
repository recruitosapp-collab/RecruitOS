import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261127170000_recruitos_worker_billing_entitlements.sql', import.meta.url);
const postflightUrl = new URL('../supabase/verification/worker_billing_entitlements_postflight.sql', import.meta.url);
const sql = await readFile(migrationUrl, 'utf8');
const postflight = await readFile(postflightUrl, 'utf8');

test('billing migration creates immutable versioned plans, subscriptions and snapshots without seeding provisional plans', () => {
  for (const table of [
    'recruitos_plan_versions', 'recruitos_tenant_subscriptions',
    'recruitos_entitlement_snapshots', 'recruitos_subscription_events',
  ]) assert.match(sql, new RegExp('create table if not exists public\\.' + table));
  assert.doesNotMatch(sql, /insert\\s+into\\s+public\\.recruitos_plan_versions/i);
  assert.match(sql, /primary key \\(plan_code, version\\)/i);
  assert.match(sql, /foreign key \\(plan_code, plan_version\\)/i);
});

test('billing and AI governance tables force RLS and are not client writable', () => {
  assert.match(sql, /alter table public\\.%I enable row level security/i);
  assert.match(sql, /alter table public\\.%I force row level security/i);
  assert.match(sql, /revoke all on table public\\.%I from public, anon, authenticated/i);
  assert.match(sql, /grant select, insert, update on table public\\.%I to service_role/i);
});

test('security-definer RPCs pin search_path and have explicit service-role grants', () => {
  const functions = [
    'recruitos_billing_get_snapshot', 'recruitos_billing_get_ai_credit_snapshot',
    'recruitos_ai_credit_reserve_with_snapshot', 'recruitos_authorize_external_ai_processing',
    'recruitos_billing_start_trial', 'recruitos_billing_switch_to_free',
    'recruitos_billing_cancel_at_period_end', 'recruitos_billing_reconcile_lifecycle',
    'recruitos_billing_record_usage',
  ];
  for (const name of functions) {
    assert.match(sql, new RegExp('create or replace function public\\.' + name + '[\\s\\S]*?security definer[\\s\\S]*?set search_path = pg_catalog, pg_temp', 'i'));
    assert.match(sql, new RegExp('public\\.' + name + '\\(', 'i'));
  }
  assert.match(sql, /grant execute on function %s to service_role/i);
  assert.match(sql, /revoke all on function %s from public, anon, authenticated/i);
});

test('plan, entitlement, subscription and AI audit history is append-only', () => {
  for (const table of [
    'recruitos_plan_versions', 'recruitos_entitlement_snapshots',
    'recruitos_subscription_events', 'recruitos_ai_processing_audit_events',
    'recruitos_usage_events',
  ]) assert.match(sql, new RegExp('before update or delete on public\\.' + table, 'i'));
});

test('AI reservations bind to a tenant-owned plan-version snapshot before reservation RPC execution', () => {
  assert.match(sql, /add column if not exists entitlement_snapshot_id uuid/i);
  assert.match(sql, /add column if not exists plan_code text/i);
  assert.match(sql, /add column if not exists plan_version integer/i);
  assert.match(sql, /foreign key \\(tenant_id, entitlement_snapshot_id\\)/i);
  assert.match(sql, /recruitos_ai_credit_reserve_with_snapshot[\\s\\S]*?entitlement_snapshot_id = p_entitlement_snapshot_id/i);
  assert.match(sql, /duplicate AI generation conflicts with its original entitlement snapshot/i);
});

test('AI entitlement snapshot reconciles expiry and rejects inactive subscriptions', () => {
  assert.match(sql, /recruitos_billing_get_ai_credit_snapshot[\\s\\S]*?recruitos_billing_reconcile_lifecycle/i);
  assert.match(sql, /status not in \\('active', 'trialing', 'grace_period'\\)/i);
  assert.match(sql, /SUBSCRIPTION_NOT_ACTIVE/i);
});

test('external AI processing requires current explicit consent and appends metadata-only audit', () => {
  assert.match(sql, /status = 'granted'/i);
  assert.match(sql, /withdrawn_at is null/i);
  assert.match(sql, /expires_at is null or .*expires_at > statement_timestamp/i);
  assert.match(sql, /unique \\(tenant_id, generation_id\\)/i);
  assert.match(sql, /consent_refs/i);
  assert.match(sql, /recruitos_ai_processing_audit_events/i);
});

test('trial/free/cancel lifecycle uses tenant row and advisory locks with idempotency', () => {
  for (const name of ['recruitos_billing_start_trial', 'recruitos_billing_switch_to_free', 'recruitos_billing_cancel_at_period_end']) {
    const start = sql.indexOf('create or replace function public.' + name);
    const end = sql.indexOf('$function$;', start);
    const block = sql.slice(start, end);
    assert.match(block, /from public\\.agencies where id = p_tenant_id for update/i);
    assert.match(block, /pg_advisory_xact_lock\\(hashtext\\('billing-subscription:'/i);
    assert.match(block, /p_idempotency_key/i);
  }
  assert.match(sql, /cancel_at_period_end = true/i);
  assert.match(sql, /dataPreserved/i);
});

test('usage metering records idempotent append-only events and tenant-period aggregates', () => {
  assert.match(sql, /unique \\(tenant_id, idempotency_key\\)/i);
  assert.match(sql, /recruitos_usage_meters/i);
  assert.match(sql, /Usage idempotency key conflicts with original event/i);
  assert.match(sql, /billing-usage:/i);
});

test('postflight verification is read-only and reports tables, RLS, grants and row counts', () => {
  const executable = postflight.replace(/--.*$/gm, '');
  assert.match(executable, /select required\\.table_name/i);
  assert.match(executable, /relforcerowsecurity/i);
  assert.match(executable, /has_function_privilege/i);
  assert.match(executable, /recruitos_entitlement_snapshots/i);
  assert.doesNotMatch(executable, /\\b(insert|update|delete|alter|drop|create|grant|revoke)\\b/i);
});
