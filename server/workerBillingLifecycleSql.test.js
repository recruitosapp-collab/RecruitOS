import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261129195000_recruitos_worker_subscription_cashfree_lifecycle.sql', import.meta.url);
const aiEntitlementUrl = new URL('../supabase/migrations/20261129192000_recruitos_worker_ai_entitlement_consent.sql', import.meta.url);
const reservationUrl = new URL('../supabase/migrations/20261129190000_recruitos_ai_credit_reservations.sql', import.meta.url);
const billingReadUrl = new URL('../supabase/migrations/20261129196000_recruitos_worker_billing_read_projection.sql', import.meta.url);
const catalogueUrl = new URL('../supabase/migrations/20261130160000_recruitos_billing_published_plan_catalogue.sql', import.meta.url);
const taxSnapshotUrl = new URL('../supabase/migrations/20261201120000_recruitos_cashfree_subscription_tax_snapshot.sql', import.meta.url);
let migration;
let aiEntitlement;
let reservationMigration;
let billingReadMigration;
let catalogueMigration;
let taxSnapshotMigration;
test('load Worker billing lifecycle SQL source', async () => {
  migration = await readFile(migrationUrl, 'utf8');
  aiEntitlement = await readFile(aiEntitlementUrl, 'utf8');
  assert.ok(migration.length > 20000);
  assert.ok(aiEntitlement.length > 10000);
  catalogueMigration = await readFile(catalogueUrl, 'utf8');
  taxSnapshotMigration = await readFile(taxSnapshotUrl, 'utf8');
});

test('subscription and Cashfree lifecycle RPCs pin search_path; AI snapshot remains a service-role invoker', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.equal((migration.match(/create or replace function public\./g) || []).length, 11);
  assert.equal((migration.match(/security definer set search_path = pg_catalog, pg_temp/g) || []).length, 11);
  assert.equal((migration.match(/security invoker set search_path = pg_catalog, pg_temp/g) || []).length, 0);
  const snapshotStart = aiEntitlement.indexOf('create or replace function public.recruitos_get_ai_credit_snapshot');
  const snapshotEnd = aiEntitlement.indexOf('create or replace function public.recruitos_authorize_ai_processing', snapshotStart);
  assert.ok(snapshotStart >= 0 && snapshotEnd > snapshotStart);
  assert.match(aiEntitlement.slice(snapshotStart, snapshotEnd), /security invoker set search_path = pg_catalog, pg_temp/);
  assert.match(migration, /revoke all on function public\.recruitos_cashfree_apply_payment_event/);
  assert.match(migration, /grant execute on function public\.recruitos_cashfree_apply_payment_event[^;]+to service_role/);
});

test('subscription, reservation, entitlement and Cashfree writes share the tenant advisory lock', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.equal((migration.match(/pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/g) || []).length, 7);
  reservationMigration ||= await readFile(reservationUrl, 'utf8');
  aiEntitlement ||= await readFile(aiEntitlementUrl, 'utf8');
  assert.equal((reservationMigration.match(/pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/g) || []).length, 2);
  assert.equal((aiEntitlement.match(/pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:'/g) || []).length, 5);
  for (const name of [
    'recruitos_subscription_start_trial', 'recruitos_subscription_cancel',
    'recruitos_subscription_switch_free', 'recruitos_cashfree_create_order_intent',
    'recruitos_cashfree_attach_provider_order', 'recruitos_cashfree_apply_payment_event',
    'recruitos_subscription_reconcile_expiry',
  ]) assert.match(migration, new RegExp('function public\\.' + name + '[\\s\\S]{0,2000}ai-credit-ledger:'));
});

test('Cashfree order and webhook tables are RLS forced and direct grants are revoked', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.equal((migration.match(/force row level security/g) || []).length, 2);
  assert.match(migration, /revoke all on public\.cashfree_order_intents from public, anon, authenticated, service_role/);
  assert.match(migration, /revoke all on public\.cashfree_webhook_events from public, anon, authenticated, service_role/);
});

test('subscription and Cashfree audit histories reject UPDATE and DELETE', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  assert.match(migration, /before update or delete on public\.subscription_events/);
  assert.match(migration, /before update or delete on public\.cashfree_webhook_events/);
  assert.match(migration, /Billing history is append-only/);
});

test('active, trial and grace subscription periods fail closed when incomplete or expired', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  catalogueMigration ||= await readFile(catalogueUrl, 'utf8');
  assert.match(migration, /subscriptions_active_period_check[\s\S]{0,300}current_period_start is not null and current_period_end is not null/);
  assert.match(migration, /subscriptions_grace_period_check[\s\S]{0,200}grace_ends_at is not null/);
  assert.match(migration, /v_subscription\.status = 'active' and \(v_subscription\.current_period_start is null or v_subscription\.current_period_end is null\)/);
  assert.match(migration, /v_subscription\.current_period_end is null or v_subscription\.current_period_end <= statement_timestamp\(\)/);
  assert.match(migration, /v_subscription\.trial_started_at is null or v_subscription\.trial_ends_at is null or v_subscription\.trial_ends_at <= statement_timestamp\(\)/);
  assert.match(migration, /v_subscription\.grace_ends_at is null or v_subscription\.grace_ends_at <= statement_timestamp\(\)/);
  assert.match(catalogueMigration, /v_subscription\.status = 'active'\s+and\s+\(v_subscription\.current_period_start is null or v_subscription\.current_period_end is null or v_subscription\.current_period_end > statement_timestamp\(\)\)/i);
 });

test('AI entitlement snapshots preserve the legacy usage floor while reading the durable ledger', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  aiEntitlement ||= await readFile(aiEntitlementUrl, 'utf8');
  const snapshotStart = aiEntitlement.indexOf('create or replace function public.recruitos_get_ai_credit_snapshot');
  const snapshotEnd = aiEntitlement.indexOf('create or replace function public.recruitos_authorize_ai_processing', snapshotStart);
  assert.ok(snapshotStart >= 0 && snapshotEnd > snapshotStart);
  const snapshot = aiEntitlement.slice(snapshotStart, snapshotEnd);
  assert.match(snapshot, /v_prior_usage integer := 0/);
  assert.match(snapshot, /v_legacy_usage integer := 0/);
  assert.match(snapshot, /from public\.workspace_stores/);
  assert.match(snapshot, /aiUsageMonthly/);
  assert.match(snapshot, /from public\.ai_credit_ledger l/);
  assert.match(snapshot, /greatest\(v_prior_usage, v_legacy_usage\)/);
  assert.match(snapshot, /v_subscription\.status not in \('free','trialing','active','past_due','grace_period'\)/);
  assert.match(snapshot, /v_subscription\.status = 'active' and v_subscription\.current_period_end is not null and v_subscription\.current_period_end <= statement_timestamp\(\)/);
  assert.match(aiEntitlement, /ai_credit_entitlement_snapshots/);
 });

test('subscription and Cashfree owner operations reuse the active Owner membership assertion', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  const start = migration.indexOf('create or replace function public.recruitos_assert_subscription_owner');
  const end = migration.indexOf('\n$$;', start);
  assert.ok(start >= 0 && end > start);
  const fn = migration.slice(start, end + 4);
  assert.match(fn, /recruitos_assert_ai_consent_owner\(p_tenant_id, p_actor_id\)/);
  assert.doesNotMatch(fn, /workspace_memberships|workspace_stores/);
  assert.match(migration, /revoke all on function public\.recruitos_assert_subscription_owner\(uuid,text\) from public, anon, authenticated, service_role/);
  assert.match(migration, /grant execute on function public\.recruitos_assert_subscription_owner\(uuid,text\) to service_role/);
});

test('Cashfree subscription checkout amount includes the immutable published-plan tax snapshot', async () => {
  taxSnapshotMigration ||= await readFile(taxSnapshotUrl, 'utf8');
  const start = taxSnapshotMigration.indexOf('create or replace function public.recruitos_cashfree_create_order_intent');
  const end = taxSnapshotMigration.indexOf('create or replace function public.recruitos_cashfree_resolve_webhook_order', start);
  const fn = taxSnapshotMigration.slice(start, end);
  assert.match(fn, /pv\.status = 'published'/);
  assert.match(fn, /pv\.signup_enabled = true/);
  assert.match(fn, /v_subtotal := case/);
  assert.match(fn, /v_gst := \(round\(v_subtotal::numeric \* 18 \/ 10000\) \* 100\)::bigint/);
  assert.match(fn, /v_amount := v_subtotal \+ v_gst/);
  assert.match(fn, /amount_paise/);
  assert.doesNotMatch(fn, /p_amount_paise|p_total_amount/);
 });

test('base reservation derives included usage from ledger when snapshot legacy usage is zero', async () => {
  migration ||= await readFile(migrationUrl, 'utf8');
  aiEntitlement ||= await readFile(aiEntitlementUrl, 'utf8');
  reservationMigration ||= await readFile(reservationUrl, 'utf8');
  const start = reservationMigration.indexOf('create or replace function public.recruitos_ai_credit_reserve(');
  const end = reservationMigration.indexOf('create or replace function public.recruitos_ai_credit_settle_reservation', start);
  const reserve = reservationMigration.slice(start, end);
  assert.match(reserve, /select coalesce\(sum\(credits_delta\), 0\)::integer[\s\S]{0,180}from public\.ai_credit_ledger/);
  const snapshotStart = aiEntitlement.indexOf('create or replace function public.recruitos_get_ai_credit_snapshot');
  const snapshotEnd = aiEntitlement.indexOf('create or replace function public.recruitos_authorize_ai_processing', snapshotStart);
  const snapshot = aiEntitlement.slice(snapshotStart, snapshotEnd);
  assert.match(snapshot, /v_prior_usage integer := 0/);
  assert.match(snapshot, /greatest\(v_prior_usage, v_legacy_usage\)/);
});


test('billing read projection is owner-only, tenant-locked and read-only', async () => {
  billingReadMigration ||= await readFile(billingReadUrl, 'utf8');
  const start = billingReadMigration.indexOf('create or replace function public.recruitos_billing_read');
  const end = billingReadMigration.indexOf('$$;', start);
  assert.ok(start >= 0 && end > start);
  const fn = billingReadMigration.slice(start, end + 3);
  assert.match(fn, /security definer[\s\S]{0,80}set search_path = pg_catalog, pg_temp/);
  assert.match(fn, /pg_advisory_xact_lock_shared\(hashtext\('ai-credit-ledger:'/);
  assert.match(fn, /public\.recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id\)/);
  assert.match(fn, /p_limit < 1 or p_limit > 100/);
  assert.match(fn, /where l\.tenant_id = p_tenant_id/);
  assert.match(fn, /subscriptionAvailable/);
  assert.match(fn, /entitlementActive/);
  assert.match(fn, /trial_started_at <= v_now/);
  assert.match(fn, /current_period_start <= v_now/);
  assert.match(fn, /bucketBalances/);
  assert.match(fn, /'purchased', null/);
  assert.match(fn, /'admin', null/);
  assert.match(fn, /'unmetered', null/);
  assert.match(fn, /totalEntries/);
  assert.doesNotMatch(fn, /\b(insert|update|delete)\b/i);
  assert.match(billingReadMigration, /revoke all on function public\.recruitos_billing_read\(uuid, text, integer\) from public, anon, authenticated/);
  assert.match(billingReadMigration, /grant execute on function public\.recruitos_billing_read\(uuid, text, integer\) to service_role/);
});
