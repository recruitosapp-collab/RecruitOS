import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261128040000_recruitos_cashfree_ai_credit_topups.sql', import.meta.url), 'utf8');
const cashfreeBaseSql = readFileSync(new URL('../supabase/migrations/20261127210000_recruitos_worker_subscription_cashfree_lifecycle.sql', import.meta.url), 'utf8');

test('top-up packages are immutable versioned snapshots with no unapproved seed values', () => {
  assert.match(sql, /create table if not exists public\.ai_credit_topup_package_versions/);
  assert.match(sql, /unique \(package_code, version\)/);
  assert.match(sql, /invoice_reference text/);
  assert.match(sql, /remaining credits are derived from the append-only grant ledger/);
  assert.match(sql, /Published AI credit package versions are immutable/);
  assert.doesNotMatch(sql, /insert into public\.ai_credit_topup_package_versions/i);
});

test('top-up order and purchase records are tenant-scoped and RLS-forced', () => {
  assert.match(sql, /unique \\(tenant_id, order_id\\)/);
  assert.match(sql, /foreign key \\(tenant_id, order_id\\)[\\s\\S]*references public\\.cashfree_ai_credit_topup_order_intents\\(tenant_id, order_id\\)/);
  assert.match(sql, /foreign key \\(tenant_id, ledger_entry_id\\)[\\s\\S]*references public\\.ai_credit_ledger\\(tenant_id, id\\)/);
  for (const table of ['cashfree_ai_credit_topup_order_intents','ai_credit_purchases','ai_credit_purchase_events']) {
    assert.match(sql, new RegExp('alter table public\\.' + table + ' enable row level security'));
    assert.match(sql, new RegExp('alter table public\\.' + table + ' force row level security'));
    assert.match(sql, new RegExp('revoke all on public\\.' + table + ' from public, anon, authenticated, service_role'));
  }
});

test('top-up intent derives credits, INR amount and validity only from a published package version', () => {
  const start = sql.indexOf('create or replace function public.recruitos_cashfree_create_ai_credit_topup_intent');
  const body = sql.slice(start, sql.indexOf('\n$$;', start));
  assert.match(body, /recruitos_assert_subscription_owner/);
  assert.match(body, /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:' \|\| p_tenant_id::text\)\)/);
  assert.match(body, /status = 'published'/);
  assert.match(body, /p\.effective_at <= statement_timestamp/);
  assert.match(body, /v_package\.amount_paise/);
  assert.match(body, /v_package\.credits/);
  assert.match(body, /v_package\.validity_days/);
});

test('top-up checkout requires an active tenant subscription and is idempotent', () => {
  assert.match(sql, /v_subscription\.status = 'free'/);
  assert.match(sql, /v_subscription\.status = 'trialing'/);
  assert.match(sql, /v_subscription\.status = 'active'/);
  assert.match(sql, /v_subscription\.status in \('past_due','grace_period'\)/);
  assert.match(sql, /unique \(tenant_id, idempotency_key\)/);
  assert.match(sql, /AI credit top-up idempotency conflict/);
});

test('Cashfree webhook resolver distinguishes top-up and subscription orders without client tenant input', () => {
  assert.match(sql, /orderKind', 'ai_credit_topup'/);
  assert.match(sql, /orderKind', 'subscription'/);
  assert.match(sql, /recruitos_cashfree_resolve_webhook_order\(p_order_id text\)/);
});

test('verified top-up payment grants exactly one expiring purchased ledger lot', () => {
  const start = sql.indexOf('create or replace function public.recruitos_cashfree_apply_ai_credit_topup_payment_event');
  const body = sql.slice(start, sql.indexOf('\n$$;', start));
  assert.match(body, /entry_type, bucket, credits_delta/);
  assert.match(body, /'purchase', 'purchased', v_order\.credits/);
  assert.match(body, /cashfree-ai-topup:' \|\| p_order_id/);
  assert.match(body, /make_interval\(days => v_order\.validity_days\)/);
  assert.match(body, /ledger_entry_id = v_entry\.id/);
});

test('top-up webhook settlement is tenant-locked, amount-bound and provider-order-bound', () => {
  const start = sql.indexOf('create or replace function public.recruitos_cashfree_apply_ai_credit_topup_payment_event');
  const body = sql.slice(start, sql.indexOf('\n$$;', start));
  assert.match(body, /pg_advisory_xact_lock/);
  assert.match(body, /v_order\.provider_order_id is null/);
  assert.match(body, /p_amount_paise <> v_order\.amount_paise/);
  assert.match(body, /p_currency is distinct from 'INR'/);
});

test('purchase audit and Cashfree webhook histories are append-only/idempotent', () => {
  assert.match(sql, /before update or delete on public\.ai_credit_purchase_events/);
  assert.match(sql, /unique \(tenant_id, event_key\)/);
  assert.match(cashfreeBaseSql, /unique \(tenant_id, provider_event_key\)/);
  assert.match(sql, /Cashfree AI credit top-up webhook idempotency conflict/);
});

test('top-up route does not accept browser-supplied price or credit quantities', () => {
  const route = readFileSync(new URL('../worker-api/billingLifecycleRoutes.js', import.meta.url), 'utf8');
  const start = route.indexOf("if (body.action === 'ai_credit_topup')");
  const body = route.slice(start, route.indexOf("if (body.action === 'checkout'", start));
  assert.match(body, /body\.packageVersionId/);
  assert.match(body, /billing\.createAiCreditTopupIntent/);
  assert.match(body, /amountPaise: intent\.amountPaise/);
  assert.doesNotMatch(body, /body\.amountPaise|body\.credits/);
  assert.match(body, /orderPurpose: 'ai_credit_topup'/);
});

test('webhook routes top-up payments to the separate grant RPC', () => {
  const route = readFileSync(new URL('../worker-api/billingLifecycleRoutes.js', import.meta.url), 'utf8');
  assert.match(route, /order\.orderKind === 'ai_credit_topup'/);
  assert.match(route, /billing\.applyAiCreditTopupPaymentEvent/);
});
