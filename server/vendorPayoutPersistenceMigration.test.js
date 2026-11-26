import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261126180000_recruitos_vendor_payout_ledger.sql', import.meta.url), 'utf8');

test('vendor payout ledger is tenant-scoped and append-only', () => {
  assert.match(sql, /create table if not exists public\\.vendor_payouts[\\s\\S]*?primary key \\(tenant_id, payout_id\\)/i);
  assert.match(sql, /create table if not exists public\\.vendor_payout_payments[\\s\\S]*?primary key \\(tenant_id, payment_id\\)/i);
  assert.match(sql, /create table if not exists public\\.vendor_payout_events[\\s\\S]*?primary key \\(tenant_id, event_id\\)/i);
  assert.match(sql, /alter table public\\.vendor_payouts enable row level security/i);
  assert.match(sql, /revoke all on table public\\.vendor_payouts[\\s\\S]*?from public, anon, authenticated, service_role/i);
  assert.match(sql, /vendor_payout_payments_transaction_reference_uidx/i);
  assert.match(sql, /commission_rate numeric\\(7,4\\)/i);
  assert.match(sql, /legacy_imported boolean/i);
  assert.match(sql, /before update or delete on public\\.vendor_payout_events/i);
});

test('atomic placement RPC composes existing placement and incentive workflow', () => {
  assert.match(sql, /public\\.recruitos_record_placement_workflow\\([\\s\\S]*?p_vendor_payout_payments jsonb/i);
  assert.match(sql, /public\\.recruitos_record_placement_workflow\\(\s*p_tenant_id,p_expected_workspace,p_workspace,p_audit_events,p_submissions,p_pipeline_events,[\\s\\S]*?p_recruiter_incentive_events\s*\)/i);
  assert.match(sql, /auth\\.role\(\)[\\s\\S]*?service_role/i);
  assert.match(sql, /paid balance does not reconcile to its payment ledger/i);
  assert.match(sql, /p_vendor_payout_payments jsonb/i);
  assert.match(sql, /v_existing_found := found/i);
  assert.match(sql, /placements_guard_vendor_payout_link/i);
});
