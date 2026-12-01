import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261201120000_recruitos_cashfree_subscription_tax_snapshot.sql', import.meta.url), 'utf8');

test('subscription order intents store an immutable, whole-INR-rounded 18 percent tax snapshot', () => {
  assert.match(migration, /add column if not exists subtotal_paise bigint/);
  assert.match(migration, /add column if not exists gst_amount_paise bigint/);
  assert.match(migration, /add column if not exists gst_rate_basis_points integer/);
  assert.match(migration, /gst_rate_basis_points = 1800/);
  assert.match(migration, /round\(v_subtotal::numeric \* 18 \/ 10000\) \* 100/);
  assert.match(migration, /amount_paise = subtotal_paise \+ gst_amount_paise/);
  assert.match(migration, /pv\.signup_enabled = true/);
});

test('legacy subscription orders without a tax snapshot cannot be retried or paid by a success webhook', () => {
  assert.match(migration, /Legacy Cashfree order has no immutable tax snapshot/);
  assert.match(migration, /create trigger cashfree_subscription_tax_snapshot_guard\s+before insert on public\.cashfree_webhook_events/i);
  assert.match(migration, /new\.event_type <> 'PAYMENT_SUCCESS'/);
  assert.match(migration, /Cashfree subscription payment requires a matching immutable tax snapshot/);
  assert.doesNotMatch(migration, /update public\.cashfree_order_intents set/i);
});

test('webhook resolver and Owner order-status read expose the same immutable subscription tax snapshot', () => {
  for (const field of ['subtotalPaise', 'gstAmountPaise', 'gstRateBasisPoints']) {
    assert.ok(migration.includes("'" + field + "'"));
  }
  assert.match(migration, /recruitos_cashfree_resolve_webhook_order\(p_order_id text\)/);
  assert.match(migration, /recruitos_cashfree_read_order_status\(\s*p_tenant_id uuid,\s*p_actor_id text,\s*p_order_id text\s*\)/);
  assert.match(migration, /revoke all on function public\.recruitos_cashfree_create_order_intent\(uuid,text,uuid,text,text\)[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_cashfree_create_order_intent\(uuid,text,uuid,text,text\)[\s\S]*?to service_role/i);
});
