import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261201130000_recruitos_cashfree_payment_evidence_read.sql', import.meta.url), 'utf8');
const functionBody = migration.match(/create or replace function public\.recruitos_billing_cashfree_payment_evidence_read\([\s\S]*?as \$\$([\s\S]*?)\$\$;/i)?.[1] || '';

test('Cashfree payment evidence read is service-role-only and reasserts the current Owner', () => {
  assert.match(functionBody, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(functionBody, /perform public\.recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id\)/);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /revoke all on function public\.recruitos_billing_cashfree_payment_evidence_read\(uuid, text, integer\)[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_billing_cashfree_payment_evidence_read\(uuid, text, integer\)[\s\S]*?to service_role/i);
});

test('payment evidence is scoped to the configured tenant and only applied successful subscription orders', () => {
  assert.match(functionBody, /webhook_event\.tenant_id = p_tenant_id/);
  assert.match(functionBody, /order_intent\.tenant_id = webhook_event\.tenant_id/);
  assert.match(functionBody, /webhook_event\.event_type = 'PAYMENT_SUCCESS'/);
  assert.match(functionBody, /webhook_event\.outcome = 'applied'/);
  assert.match(functionBody, /order_intent\.status = 'paid'/);
  assert.match(functionBody, /order_intent\.payment_id = webhook_event\.payment_id/);
  assert.match(functionBody, /payment\.tenant_id = webhook_event\.tenant_id/);
  assert.match(functionBody, /invoice\.tenant_id = payment\.tenant_id/);
  assert.match(functionBody, /limit p_limit \+ 1/);
  assert.match(functionBody, /p_limit not between 1 and 100/);
});

test('public projection contains no order/payment IDs, tenant/actor IDs, idempotency keys or raw hashes', () => {
  for (const key of ['invoiceNumber', 'billingInterval', 'subtotalPaise', 'gstAmountPaise', 'expectedAmountPaise', 'amountPaise', 'currency', 'receivedAt', 'outcome', 'reason']) {
    assert.match(functionBody, new RegExp("'" + key + "'"));
  }
  assert.doesNotMatch(functionBody, /jsonb_build_object\([\s\S]{0,800}'(?:tenantId|actorId|orderId|paymentId|providerOrderReference|payloadSha256|idempotencyKey)'/i);
  assert.doesNotMatch(migration, /grant select on table public\.(?:cashfree_webhook_events|cashfree_order_intents|billing_payments)/i);
});
