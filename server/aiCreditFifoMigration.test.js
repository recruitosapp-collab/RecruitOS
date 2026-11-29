import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261128030000_recruitos_ai_credit_fifo_admin_adjustments.sql', import.meta.url), 'utf8');

test('allocation history is tenant-scoped, RLS-forced and append-only', () => {
  assert.match(sql, /create table if not exists public\.ai_credit_reservation_allocations/);
  assert.match(sql, /foreign key \(tenant_id, reservation_id\)[\s\S]*references public\.ai_credit_reservations\(tenant_id, id\)/);
  assert.match(sql, /foreign key \(tenant_id, grant_ledger_entry_id\)[\s\S]*references public\.ai_credit_ledger\(tenant_id, id\)/);
  assert.match(sql, /alter table public\.ai_credit_reservation_allocations enable row level security/);
  assert.match(sql, /alter table public\.ai_credit_reservation_allocations force row level security/);
  assert.match(sql, /before update or delete on public\.ai_credit_reservation_allocations/);
});
test('reservation buckets include purchased/admin while preserving included/unmetered', () => {
  assert.match(sql, /check \(bucket in \('included','purchased','admin','unmetered'\)\)/);
});
test('tenant advisory lock remains the first serialization boundary for reservations', () => {
  const start = sql.indexOf('create or replace function public.recruitos_ai_credit_reserve(');
  const body = sql.slice(start, sql.indexOf('\n$$;', start));
  assert.match(body, /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:' \|\| p_tenant_id::text\)\)/);
});
test('zero or null plan snapshots cannot consume a stale included grant', () => {
  assert.match(sql, /if found then\s+if p_included_credits is null or p_included_credits = 0/);
  assert.match(sql, /if p_included_credits is null or p_included_credits = 0 then\s+v_available := 0/);
});
test('spending policy consumes included, then purchased, then admin with expiry/FIFO ordering', () => {
  assert.match(sql, /if v_available >= 1 then[\s\S]*v_bucket := 'included'/);
  assert.match(sql, /array\['purchased', 'admin'\]/);
  assert.match(sql, /order by l\.expires_at asc nulls last, l\.created_at asc, l\.id asc/);
  assert.match(sql, /recruitos_ai_credit_grant_available\(p_tenant_id, l\.id\) > 0/);
});
test('each purchased/admin reservation is allocated to one exact grant lot atomically', () => {
  assert.match(sql, /insert into public\.ai_credit_reservation_allocations[\s\S]*v_selected_grant_id/);
  assert.match(sql, /Purchased\/admin credit reservation allocation is required/);
  assert.match(sql, /AI credit allocation tenant\/reservation\/grant mismatch/);
});
test('expired credit lots expire their in-flight reservations before settlement', () => {
  assert.match(sql, /credit_expires_at is not null and credit_expires_at <= v_now/);
  assert.match(sql, /v_reservation\.credit_expires_at <= v_now/);
});
test('refund restores a committed lot allocation only when the append-only refund exists', () => {
  assert.match(sql, /r\.status = 'committed' and not exists \([\s\S]*entry_type = 'refund'[\s\S]*reference_id = a\.generation_id/);
});
test('provider refund debits are attributed to the exact grant lot', () => {
  assert.match(sql, /d\.entry_type in \('admin_adjustment','expiration','refund','purchase'\)/);
  assert.match(sql, /d\.reference_id = l\.id::text/);
});
test('historical usage must reconcile to a committed reservation and exact ledger entry', () => {
  assert.match(sql, /r\.bucket = u\.bucket and r\.status = 'committed' and r\.ledger_entry_id = u\.id/);
});
test('purchased/admin lots require an explicit future expiry to be spendable', () => {
  assert.match(sql, /l\.expires_at is not null and l\.expires_at > statement_timestamp/);
  assert.match(sql, /l\.expires_at is not null and l\.expires_at > v_now/);
  assert.match(sql, /p_expires_at is null/);
});
test('admin grants require owner approval, positive credits, expiry and idempotency', () => {
  assert.match(sql, /recruitos_ai_credit_grant_admin[\s\S]*p_credits < 1[\s\S]*p_expires_at is null[\s\S]*recruitos_assert_subscription_owner/);
  assert.match(sql, /Admin AI credit grant idempotency conflict/);
});
test('admin revocations cannot exceed the unspent grant balance', () => {
  assert.match(sql, /recruitos_ai_credit_revoke_admin[\s\S]*recruitos_ai_credit_grant_available/);
  assert.match(sql, /p_credits > v_available/);
  assert.match(sql, /v_grant\.id::text/);
  assert.match(sql, /v_existing\.expires_at is distinct from v_grant\.expires_at/);
});
test('billing read reuses the same per-lot availability helper as reservation spending', () => {
  assert.match(sql, /sum\(public\.recruitos_ai_credit_grant_available\(p_tenant_id, l\.id\)\)/);
  assert.match(sql, /l\.entry_type = 'purchase' and l\.credits_delta > 0 and l\.expires_at > v_now/);
  assert.match(sql, /l\.entry_type = 'admin_adjustment' and l\.credits_delta > 0 and l\.expires_at > v_now/);
});
test('billing read projection reports net purchased/admin balances after live reservations', () => {
  assert.match(sql, /'purchased', v_purchased_balance/);
  assert.match(sql, /'admin', v_admin_balance/);
  assert.match(sql, /v_included::bigint - v_used - v_reserved_included/);
});
