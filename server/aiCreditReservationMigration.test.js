import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [reservations, semantics] = await Promise.all([
  readFile(new URL('../supabase/migrations/20261127110000_recruitos_ai_credit_reservations.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261127133000_recruitos_ai_credit_ledger_semantics.sql', import.meta.url), 'utf8'),
]);

test('AI reservations are tenant-scoped, unique by generation and RLS-forced', () => {
  assert.match(reservations, /tenant_id uuid not null references public\.agencies\(id\)/);
  assert.match(reservations, /unique \(tenant_id, generation_id\)/);
  assert.match(reservations, /alter table public\.ai_credit_reservations enable row level security/);
  assert.match(reservations, /alter table public\.ai_credit_reservations force row level security/);
  assert.match(reservations, /new\.tenant_id, new\.generation_id/);
});

test('reserve and settle serialize against the same tenant ledger lock', () => {
  const reserveStart = reservations.indexOf('create or replace function public.recruitos_ai_credit_reserve(');
  const settleStart = reservations.indexOf('create or replace function public.recruitos_ai_credit_settle_reservation(');
  const reserve = reservations.slice(reserveStart, reservations.indexOf('\n$$;', reserveStart));
  const settle = reservations.slice(settleStart, reservations.indexOf('\n$$;', settleStart));
  const lock = /pg_advisory_xact_lock\(hashtext\('ai-credit-ledger:' \|\| p_tenant_id::text\)\)/;
  assert.match(reserve, lock);
  assert.match(settle, lock);
  assert.match(reserve, /where tenant_id = p_tenant_id and generation_id = p_generation_id/);
});

test('reservation validates bounded TTL, month, task and generation identity', () => {
  const start = reservations.indexOf('create or replace function public.recruitos_ai_credit_reserve(');
  const body = reservations.slice(start, reservations.indexOf('\n$$;', start));
  assert.match(body, /p_ttl_seconds < 60 or p_ttl_seconds > 1800/);
  assert.match(body, /p_generation_id <> btrim\(p_generation_id\)/);
  assert.match(body, /p_month <> to_char\(v_now at time zone 'UTC', 'YYYY-MM'\)/);
  assert.match(body, /p_task not in \('match', 'jd', 'cv', 'email'\)/);
});

test('settlement commits usage on success and releases without debit on failure', () => {
  const start = reservations.indexOf('create or replace function public.recruitos_ai_credit_settle_reservation(');
  const body = reservations.slice(start, reservations.indexOf('\n$$;', start));
  assert.match(body, /if p_outcome = 'failure' then[\s\S]*status = 'released'/);
  assert.match(body, /entry_type, bucket, credits_delta/);
  assert.match(body, /status = 'committed', ledger_entry_id = v_entry\.id/);
  assert.match(body, /v_reservation\.status <> 'reserved'/);
});

test('RPC execution is service-role-only and the retired post-generation RPC is revoked', () => {
  assert.match(reservations, /revoke execute on function public\.recruitos_ai_credit_record_usage[\s\S]*from public, anon, authenticated, service_role/);
  assert.match(reservations, /grant execute on function public\.recruitos_ai_credit_reserve[\s\S]*to service_role/);
  assert.match(reservations, /grant execute on function public\.recruitos_ai_credit_settle_reservation[\s\S]*to service_role/);
  assert.match(reservations, /revoke all on function public\.recruitos_ai_credit_reserve[\s\S]*from public, anon, authenticated/);
});

test('ledger semantics are enforced for new writes without validating legacy rows during rollout', () => {
  assert.match(semantics, /credits_delta between -1000000 and 1000000/);
  assert.match(semantics, /\) not valid;/);
  assert.match(semantics, /Existing rows require separate read-only reconciliation before VALIDATE CONSTRAINT/);
});
