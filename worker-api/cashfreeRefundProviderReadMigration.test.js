import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261201110000_recruitos_cashfree_refund_provider_events_read.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/cashfree_refund_provider_events_read_postflight.sql', import.meta.url), 'utf8');
const functionBody = migration.match(/create or replace function public\.recruitos_billing_refund_provider_events_read\([\s\S]*?as \$\$([\s\S]*?)\$\$;/i)?.[1] || '';

test('refund evidence read RPC is service-role-only and checks the current tenant Owner', () => {
  assert.match(functionBody, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(functionBody, /recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id::text\)/);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /revoke all on function public\.recruitos_billing_refund_provider_events_read\([\s\S]*?\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_billing_refund_provider_events_read\([\s\S]*?\) to service_role/i);
});

test('read projection requires an invoice belonging to the supplied tenant', () => {
  assert.match(functionBody, /invoice\.tenant_id = p_tenant_id and invoice\.id = p_invoice_id/);
  assert.match(functionBody, /p_limit < 1 or p_limit > 100/);
  assert.match(functionBody, /provider_event\.tenant_id = p_tenant_id/);
  assert.match(functionBody, /provider_event\.invoice_id = p_invoice_id/);
});

test('read projection returns only safe provider status fields', () => {
  for (const key of ['id', 'eventKind', 'providerStatus', 'amountPaise', 'currency', 'eventTime', 'outcome', 'receivedAt']) {
    assert.ok(functionBody.includes("'" + key + "'"));
  }
  for (const secret of ['provider_refund_id', 'cf_payment_id', 'payload_sha256', 'provider_order_reference', 'merchant_refund_id']) {
    assert.equal(functionBody.includes(secret), false);
  }
  assert.match(functionBody, /'events', v_events, 'truncated', v_truncated/);
});

test('read projection uses deterministic bounded pagination', () => {
  assert.match(functionBody, /row_number\(\) over/);
  assert.match(functionBody, /count\(\*\) over \(\)/);
  assert.match(functionBody, /page\.row_number <= p_limit/);
});

test('postflight is read-only and verifies owner gate, grants and direct table denial', () => {
  assert.match(postflight, /^\s*-- READ-ONLY/m);
  assert.match(postflight, /read_function_asserts_current_owner/);
  assert.match(postflight, /service_role_can_execute/);
  assert.match(postflight, /anon_cannot_execute/);
  assert.match(postflight, /authenticated_cannot_execute_directly/);
  assert.match(postflight, /service_role_cannot_read_provider_table_directly/);
  assert.doesNotMatch(postflight, /^\s*(insert|update|delete|alter|create|drop|truncate)\b/im);
});
