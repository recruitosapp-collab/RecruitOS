import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261127074000_recruitos_vendor_payout_ledger.sql', import.meta.url), 'utf8');
const parentSql = readFileSync(new URL('../supabase/migrations/20261126170000_recruitos_recruiter_incentive_ledger.sql', import.meta.url), 'utf8');
const count = (pattern) => (sql.match(pattern) || []).length;

test('vendor payout migration defines each ledger table and trigger exactly once', () => {
  assert.equal(count(/create table if not exists public\.vendor_payouts\s*\(/gi), 1);
  assert.equal(count(/create table if not exists public\.vendor_payout_payments\s*\(/gi), 1);
  assert.equal(count(/create table if not exists public\.vendor_payout_events\s*\(/gi), 1);
  assert.equal(count(/create or replace function public\.recruitos_guard_vendor_payout_mutation\s*\(/gi), 1);
  assert.equal(count(/create or replace function public\.recruitos_reject_vendor_payout_ledger_mutation\s*\(/gi), 1);
  assert.equal(count(/create or replace function public\.recruitos_guard_placement_vendor_payout_link\s*\(/gi), 1);
});

test('vendor payout RPC extends the exact placement parent signature and is service-role only', () => {
  assert.equal(count(/create or replace function public\.recruitos_record_placement_workflow\s*\(/gi), 1);
  const signature = sql.match(/create or replace function public\.recruitos_record_placement_workflow\s*\(([\s\S]*?)\) returns jsonb/i)?.[1];
  const parentSignature = parentSql.match(/create or replace function public\.recruitos_record_placement_workflow\s*\(([\s\S]*?)\)\s*returns jsonb/i)?.[1];
  assert.ok(signature);
  assert.ok(parentSignature);
  assert.equal(signature.split(',').length, 19);
  assert.equal(parentSignature.split(',').length, 16);
  assert.ok(sql.includes("to_regprocedure('public.recruitos_record_placement_workflow(uuid,jsonb"));
  assert.ok(sql.includes("if coalesce(auth.role(),'') <> 'service_role' then"));
  assert.match(sql, /grant execute on function public\.recruitos_record_placement_workflow\([\s\S]*?to service_role;/i);
  assert.match(sql, /revoke all on function public\.recruitos_record_placement_workflow\([\s\S]*?from public,anon,authenticated;/i);
});

test('all four functions pin search_path and no function uses public search_path', () => {
  assert.equal(count(/search_path=pg_catalog,pg_temp/gi), 4);
  assert.doesNotMatch(sql, /search_path\s*=\s*public/i);
  assert.match(sql, /auth\.role\(\)/);
});

test('payment currency and method constraints are separate and the malformed duplicate tail is absent', () => {
  assert.match(sql, /currency text not null check \(currency ~ '\^\[A-Z\]\{3\}\$'\),\s*method text not null check \(method in \(/i);
  assert.doesNotMatch(sql, /vendor_payout_payments_transaction_reference_uidx[\s\S]*vendor_payout_payments_transaction_reference_uidx/i);
});

test('preflight dollar quoting is balanced and all ledger relations are schema-qualified', () => {
  assert.equal(count(/\$\$/g) % 2, 0);
  assert.ok(sql.includes('do $vendor_payout_preflight$'));
  assert.ok(sql.includes('$vendor_payout_preflight$;'));
  assert.match(sql, /public\.placements/);
  assert.match(sql, /public\.vendor_payouts/);
  assert.match(sql, /public\.vendor_payout_payments/);
  assert.match(sql, /public\.vendor_payout_events/);
});

 
test('ledger tables enable RLS and revoke direct client and service-role table access', () => {
  for (const table of ['vendor_payouts', 'vendor_payout_payments', 'vendor_payout_events']) {
    assert.ok(sql.includes('alter table public.' + table + ' enable row level security'));
  }
  assert.ok(sql.includes('revoke all on table public.vendor_payouts, public.vendor_payout_payments, public.vendor_payout_events'));
  assert.ok(sql.includes('from public,anon,authenticated,service_role;'));
  assert.ok(sql.includes('language plpgsql security definer set search_path=pg_catalog,pg_temp'));
});
