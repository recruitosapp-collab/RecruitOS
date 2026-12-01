import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261201150000_recruitos_cashfree_refund_payment_context.sql', import.meta.url), 'utf8');

test('Cashfree refund preparation is service-role-only and rechecks current tenant Owner', () => {
  assert.match(sql, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(sql, /recruitos_assert_subscription_owner\(p_tenant_id, v_actor_id::text\)/);
  assert.match(sql, /revoke all on function public\.recruitos_prepare_cashfree_refund[\s\S]*from public, anon, authenticated, service_role/);
  assert.match(sql, /grant execute on function public\.recruitos_prepare_cashfree_refund[\s\S]*to service_role/);
});

test('Cashfree refund preparation requires one exact applied signed payment and immutable INR snapshots', () => {
  assert.match(sql, /cashfree_webhook_events webhook_event/);
  assert.match(sql, /webhook_event\.event_type = 'PAYMENT_SUCCESS'/);
  assert.match(sql, /webhook_event\.outcome = 'applied'/);
  assert.match(sql, /order_intent\.status = 'paid'/);
  assert.match(sql, /invoice\.total_amount_paise = payment\.paid_amount_paise/);
  assert.match(sql, /payment\.paid_amount_paise = order_intent\.amount_paise/);
  assert.match(sql, /order_intent\.gst_rate_basis_points = 1800/);
  assert.match(sql, /v_global_payment_count <> 1 or v_global_order_count <> 1/);
});

test('Cashfree refund preparation enforces six-month eligibility and creates only an immutable account snapshot', () => {
  assert.match(sql, /v_payment\.paid_at >= v_now - interval '6 months'/);
  assert.match(sql, /p_requested_amount_paise > v_payment\.paid_amount_paise/);
  assert.match(sql, /refund_amount_exceeds_payment/);
  assert.ok(sql.includes("payment.provider_order_reference ~ '^rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}
  assert.match(sql, /insert into public\.billing_refund_accounts/);
  assert.match(sql, /on conflict \(tenant_id, invoice_id, payment_reference\) do nothing/);
  assert.match(sql, /v_account\.paid_amount_paise is distinct from v_payment\.paid_amount_paise/);
  assert.doesNotMatch(sql, /fetch\(|https:\/\/sandbox\.cashfree\.com/i);
});
"));
  assert.ok(sql.includes('for key share of payment'));
  assert.ok(sql.indexOf('if p_requested_amount_paise is not null') < sql.indexOf('insert into public.billing_refund_accounts'));
  assert.match(sql, /insert into public\.billing_refund_accounts/);
  assert.match(sql, /on conflict \(tenant_id, invoice_id, payment_reference\) do nothing/);
  assert.match(sql, /v_account\.paid_amount_paise is distinct from v_payment\.paid_amount_paise/);
  assert.doesNotMatch(sql, /fetch\(|https:\/\/sandbox\.cashfree\.com/i);
});
