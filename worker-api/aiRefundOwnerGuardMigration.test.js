import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261129194000_recruitos_ai_credit_refund_owner_guard.sql', import.meta.url), 'utf8');

function refundBody() {
  const start = sql.indexOf('create or replace function public.recruitos_ai_credit_refund(');
  const end = sql.indexOf('\n$$;', start);
  assert.ok(start >= 0 && end > start, 'refund function body must be present');
  return sql.slice(start, end + 4);
}

test('AI credit refunds use the transaction-locked active owner assertion', () => {
  const body = refundBody();
  assert.match(body, /perform public\.recruitos_assert_ai_consent_owner\(p_tenant_id, p_actor_id\)/);
  assert.match(body, /pg_advisory_xact_lock/);
  assert.match(body, /AI refund idempotency conflict/);
  assert.match(body, /already been refunded/);
  assert.doesNotMatch(body, /workspace_memberships|workspace_stores/);
});

test('AI refund RPC remains service-role-only', () => {
  assert.match(sql, /revoke all on function public\.recruitos_ai_credit_refund\(uuid,text,text,text,text\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.recruitos_ai_credit_refund\(uuid,text,text,text,text\) to service_role/);
});
