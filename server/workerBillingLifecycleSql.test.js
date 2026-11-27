import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261128120000_recruitos_worker_subscription_cashfree_lifecycle.sql', import.meta.url);
const aiEntitlementUrl = new URL('../supabase/migrations/20261127160000_recruitos_worker_ai_billing.sql', import.meta.url);
const reservationUrl = new URL('../supabase/migrations/20261127110000_recruitos_ai_credit_reservations.sql', import.meta.url);
let migration;
let aiEntitlement;
let reservation;

test('load subscription lifecycle migration and its existing AI dependencies', async () => {
  migration = await readFile(migrationUrl, 'utf8');
  aiEntitlement = await readFile(aiEntitlementUrl, 'utf8');
  reservation = await readFile(reservationUrl, 'utf8');
  assert.ok(migration.length > 30000);
  assert.match(migration, /recruitos_ai_entitlement_snapshots/);
  assert.doesNotMatch(migration, /public\.ai_credit_entitlement_snapshots/);
});

test('plan versions and subscriptions are durable, RLS-forced and service-role read-only', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.match(migration, /create table if not exists public\.plans/);
  assert.match(migration, /create table if not exists public\.plan_versions/);
  assert.match(migration, /create table if not exists public\.subscriptions/);
  assert.match(migration, /execute format\('alter table public\.%I force row level security', t\)/);
  assert.match(migration, /grant select on public\.plans, public\.plan_versions, public\.subscriptions/);
  assert.match(migration, /revoke all on table public\.%I from public, anon, authenticated, service_role/);
});

test('published plan terms are immutable and AI credit policy is internally consistent', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.match(migration, /recruitos_guard_plan_version_mutation/);
  assert.match(migration, /Published plan version terms are immutable/);
  assert.match(migration, /plan_versions_ai_credit_enforcement_check/);
  assert.match(migration, /included_ai_credits is null and enforcement_enabled = false/);
  assert.match(migration, /included_ai_credits is not null and enforcement_enabled = true/);
  assert.doesNotMatch(migration, /insert into public\.plans|insert into public\.plan_versions/i);
});

test('subscription transitions create immutable snapshots in the existing AI entitlement ledger', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  aiEntitlement ||= await readFile(aiEntitlementUrl, 'utf8');
  assert.match(migration, /recruitos_snapshot_subscription_ai_entitlement/);
  assert.match(migration, /recruitos_create_ai_entitlement_snapshot\(/);
  assert.match(migration, /subscription:' \|\| new\.revision::text/);
  assert.match(migration, /v_credits, 0, v_enforcement/);
  assert.match(migration, /recruitos_get_ai_entitlement_snapshot/);
  assert.match(migration, /perform public\.recruitos_subscription_reconcile_expiry\(p_tenant_id\)/);
  assert.match(aiEntitlement, /recruitos_ai_entitlement_snapshots/);
});

test('subscription, Cashfree and AI snapshot mutations use tenant transaction locks', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  for (const name of [
    'recruitos_subscription_start_trial','recruitos_subscription_cancel',
    'recruitos_subscription_switch_free','recruitos_cashfree_create_order_intent',
    'recruitos_cashfree_attach_provider_order','recruitos_cashfree_apply_payment_event',
    'recruitos_subscription_reconcile_expiry',
  ]) {
    const start = migration.indexOf('create or replace function public.' + name);
    assert.ok(start >= 0, name);
    const fn = migration.slice(start, start + 2200);
    assert.match(fn, /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/);
  }
  assert.match(migration, /recruitos_get_ai_entitlement_snapshot[\s\S]{0,700}recruitos_subscription_reconcile_expiry/);
});

test('trial, paid, grace, cancellation and expiry snapshots expire at their actual lifecycle boundary', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.match(migration, /least\(v_expires, new\.trial_ends_at\)/);
  assert.match(migration, /least\(v_expires, new\.current_period_end\)/);
  assert.match(migration, /least\(v_expires, new\.grace_ends_at\)/);
  assert.match(migration, /elsif new\.status <> 'free' then[\s\S]{0,120}v_credits := 0/);
  assert.match(migration, /updated_by = 'system-expiry'/);
});

test('Cashfree order intents are idempotent, expire, and allow only one pending checkout per tenant', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.match(migration, /unique \(tenant_id, idempotency_key\)/);
  assert.match(migration, /cashfree_one_pending_order_per_tenant_idx/);
  assert.match(migration, /expires_at timestamptz not null default/);
  assert.match(migration, /status = 'expired'[\s\S]{0,160}expires_at <= statement_timestamp\(\)/);
  assert.match(migration, /A Cashfree checkout is already pending for this workspace/);
  assert.match(migration, /Expired Cashfree order cannot activate a subscription/);
});

test('Cashfree price is sourced from immutable published plan version and active-period downgrades fail closed', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  const start = migration.indexOf('create or replace function public.recruitos_cashfree_create_order_intent');
  const end = migration.indexOf('create or replace function public.recruitos_cashfree_attach_provider_order', start);
  const fn = migration.slice(start, end);
  assert.match(fn, /pv\.status = 'published'/);
  assert.match(fn, /v_amount := case when p_billing_interval/);
  assert.match(fn, /Plan changes are blocked while the current paid\/grace period is active/);
  assert.doesNotMatch(fn, /p_amount_paise|p_total_amount/);
});

test('billing and provider histories are append-only and Cashfree order identity is immutable', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.match(migration, /before update or delete on public\.subscription_events/);
  assert.match(migration, /before update or delete on public\.cashfree_webhook_events/);
  assert.match(migration, /tenant_entitlement_overrides_append_only/);
  assert.match(migration, /Cashfree order intent identity and price are immutable/);
  assert.match(migration, /Paid Cashfree order is immutable/);
});

test('Cashfree tables are RLS-forced and direct writes are revoked', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.match(migration, /alter table public\.cashfree_order_intents force row level security/);
  assert.match(migration, /alter table public\.cashfree_webhook_events force row level security/);
  assert.match(migration, /revoke all on public\.cashfree_order_intents from public, anon, authenticated, service_role/);
  assert.match(migration, /revoke all on public\.cashfree_webhook_events from public, anon, authenticated, service_role/);
});

test('base reservation still derives included usage from the append-only ledger', async () => {
  reservation ||= await readFile(reservationUrl, 'utf8');
  const start = reservation.indexOf('create or replace function public.recruitos_ai_credit_reserve(');
  const end = reservation.indexOf('create or replace function public.recruitos_ai_credit_settle_reservation', start);
  const reserve = reservation.slice(start, end);
  assert.match(reserve, /select coalesce\(sum\(credits_delta\), 0\)::integer[\s\S]{0,180}from public\.ai_credit_ledger/);
});
