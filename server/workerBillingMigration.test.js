import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261127170000_recruitos_worker_billing_entitlements.sql', import.meta.url);
const postflightUrl = new URL('../supabase/verification/worker_billing_entitlements_postflight.sql', import.meta.url);
const sql = await readFile(migrationUrl, 'utf8');
const postflight = await readFile(postflightUrl, 'utf8');

test('creates versioned plans/subscriptions/snapshots without seeding provisional plans', () => {
  for (const table of ['recruitos_plan_versions', 'recruitos_tenant_subscriptions', 'recruitos_entitlement_snapshots', 'recruitos_subscription_events']) {
    assert.ok(sql.includes('create table if not exists public.' + table));
  }
  assert.equal(sql.toLowerCase().includes('insert into public.recruitos_plan_versions'), false);
  assert.ok(sql.includes('primary key (plan_code, version)'));
  assert.ok(sql.includes('foreign key (plan_code, plan_version)'));
});

test('billing and AI governance tables force RLS and restrict client roles', () => {
  assert.ok(sql.includes('alter table public.%I enable row level security'));
  assert.ok(sql.includes('alter table public.%I force row level security'));
  assert.ok(sql.includes('revoke all on table public.%I from public, anon, authenticated'));
  assert.ok(sql.includes('grant select, insert, update on table public.%I to service_role'));
});

test('security-definer RPCs pin search_path and have service-role-only execute grants', () => {
  const functions = ['recruitos_billing_get_snapshot', 'recruitos_billing_get_ai_credit_snapshot', 'recruitos_ai_credit_reserve_with_snapshot', 'recruitos_authorize_external_ai_processing', 'recruitos_billing_start_trial', 'recruitos_billing_switch_to_free', 'recruitos_billing_cancel_at_period_end', 'recruitos_billing_reconcile_lifecycle', 'recruitos_billing_record_usage'];
  for (const name of functions) {
    const start = sql.indexOf('create or replace function public.' + name);
    assert.ok(start >= 0, name + ' is defined');
    const end = sql.indexOf('$function$;', start);
    const block = sql.slice(start, end);
    assert.ok(block.includes('security definer'), name + ' is security definer');
    assert.ok(block.includes('set search_path = pg_catalog, pg_temp'), name + ' pins search_path');
  }
  assert.ok(sql.includes('grant execute on function %s to service_role'));
  assert.ok(sql.includes('revoke all on function %s from public, anon, authenticated'));
});

test('plan, snapshot, subscription and AI audit history is append-only', () => {
  for (const table of ['recruitos_plan_versions', 'recruitos_entitlement_snapshots', 'recruitos_subscription_events', 'recruitos_ai_processing_audit_events', 'recruitos_usage_events']) {
    assert.ok(sql.includes('before update or delete on public.' + table));
  }
});

test('AI reservations bind tenant-owned entitlement snapshot and exact plan version', () => {
  assert.ok(sql.includes('add column if not exists entitlement_snapshot_id uuid'));
  assert.ok(sql.includes('add column if not exists plan_code text'));
  assert.ok(sql.includes('add column if not exists plan_version integer'));
  assert.ok(sql.includes('foreign key (tenant_id, entitlement_snapshot_id)'));
  assert.ok(sql.includes('recruitos_ai_credit_reserve_with_snapshot'));
  assert.ok(sql.includes('entitlement_snapshot_id = p_entitlement_snapshot_id'));
  assert.ok(sql.includes('Duplicate AI generation conflicts with its original entitlement snapshot'));
  const start = sql.indexOf('create or replace function public.recruitos_ai_credit_reserve_with_snapshot');
  const end = sql.indexOf('$function$;', start);
  const block = sql.slice(start, end);
  assert.ok(block.indexOf("v_result->>'duplicate'") < block.indexOf("v_result->>'allowed'"));
});

test('AI entitlement reads reconcile lifecycle and reject inactive subscriptions', () => {
  const start = sql.indexOf('create or replace function public.recruitos_billing_get_ai_credit_snapshot');
  const end = sql.indexOf('$function$;', start);
  const block = sql.slice(start, end);
  assert.ok(block.includes('recruitos_billing_reconcile_lifecycle'));
  assert.ok(block.includes("status not in ('active', 'trialing', 'grace_period')"));
  assert.ok(block.includes('SUBSCRIPTION_NOT_ACTIVE'));
});

test('external AI processing requires current explicit consent and appends immutable audit', () => {
  const start = sql.indexOf('create or replace function public.recruitos_authorize_external_ai_processing');
  const end = sql.indexOf('$function$;', start);
  const block = sql.slice(start, end);
  assert.ok(block.includes("status = 'granted'"));
  assert.ok(block.includes('withdrawn_at is null'));
  assert.ok(block.includes('expires_at > statement_timestamp()'));
  assert.ok(block.includes('recruitos_ai_processing_audit_events'));
  assert.ok(sql.includes('unique (tenant_id, generation_id)'));
});

test('trial/free/cancel lifecycle uses tenant row locks, advisory locks and idempotency keys', () => {
  for (const name of ['recruitos_billing_start_trial', 'recruitos_billing_switch_to_free', 'recruitos_billing_cancel_at_period_end']) {
    const start = sql.indexOf('create or replace function public.' + name);
    const end = sql.indexOf('$function$;', start);
    const block = sql.slice(start, end);
    assert.ok(block.includes('from public.agencies where id = p_tenant_id for update'), name + ' locks tenant row');
    assert.ok(block.includes("pg_advisory_xact_lock(hashtext('billing-subscription:'"), name + ' locks subscription lifecycle');
    assert.ok(block.includes('p_idempotency_key'), name + ' requires idempotency');
  }
  assert.ok(sql.includes('cancel_at_period_end = true'));
  assert.ok(sql.includes('dataPreserved'));
});

test('usage metering records idempotent append-only events and aggregates', () => {
  assert.ok(sql.includes('unique (tenant_id, idempotency_key)'));
  assert.ok(sql.includes('recruitos_usage_meters'));
  assert.ok(sql.includes('Usage idempotency key conflicts with original event'));
  assert.ok(sql.includes('billing-usage:'));
});

test('postflight is read-only and reports RLS, grants and row counts', () => {
  const executable = postflight.replace(/--.*$/gm, '');
  assert.ok(executable.toLowerCase().includes('select required.table_name'));
  assert.ok(executable.includes('relforcerowsecurity'));
  assert.ok(executable.includes('has_function_privilege'));
  assert.ok(executable.includes('recruitos_entitlement_snapshots'));
  assert.equal(/^\s*(insert|update|delete|alter|drop|create|grant|revoke)\b/im.test(executable), false);
});
