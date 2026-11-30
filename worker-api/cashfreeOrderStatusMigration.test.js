import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/20261201090000_recruitos_cashfree_order_status_read.sql', import.meta.url), 'utf8');
test('Cashfree order status read requires both persisted order kinds and current Owner assertion', () => {
  assert.match(migration, /to_regclass\('public\.cashfree_order_intents'\)/);
  assert.match(migration, /to_regclass\('public\.cashfree_ai_credit_topup_order_intents'\)/);
  assert.match(migration, /to_regprocedure\('public\.recruitos_assert_subscription_owner\(uuid,text\)'\)/);
  assert.match(migration, /perform public\.recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id\)/);
});
test('Cashfree order status is read-only and filtered by both tenant and exact order ID', () => {
  assert.match(migration, /where o\.tenant_id = p_tenant_id and o\.order_id = p_order_id/);
  assert.match(migration, /'orderKind', 'subscription'/);
  assert.match(migration, /'orderKind', 'ai_credit_topup'/);
  assert.doesNotMatch(migration, /\b(insert|update|delete)\s+into\s+public\.(cashfree_order_intents|cashfree_ai_credit_topup_order_intents)/i);
});
test('Cashfree order status RPC is service-role-only with a pinned search path', () => {
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(migration, /revoke all on function public\.recruitos_cashfree_read_order_status\(uuid,text,text\) from public, anon, authenticated, service_role/);
  assert.match(migration, /grant execute on function public\.recruitos_cashfree_read_order_status\(uuid,text,text\) to service_role/);
});
