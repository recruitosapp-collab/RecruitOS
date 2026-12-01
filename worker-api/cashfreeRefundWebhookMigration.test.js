import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261201100000_recruitos_cashfree_refund_webhook_reconciliation.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/cashfree_refund_webhook_postflight.sql', import.meta.url), 'utf8');
const functionBody = migration.match(/create or replace function public\.recruitos_reconcile_cashfree_refund_webhook\([\s\S]*?as \$\$([\s\S]*?)\$\$;/i)?.[1] || '';

test('Cashfree refund reconciliation is service-role-only and accepts no caller tenant or actor', () => {
  assert.match(functionBody, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.doesNotMatch(functionBody, /\bp_tenant_id\b|\bp_actor_id\b/);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /revoke all on function public\.recruitos_reconcile_cashfree_refund_webhook\([\s\S]*?\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_reconcile_cashfree_refund_webhook\([\s\S]*?\) to service_role/i);
});

test('tenant is resolved from the exact order, Cashfree payment and submitted merchant refund references', () => {
  assert.match(functionBody, /payment\.provider_code = 'cashfree'/);
  assert.match(functionBody, /payment\.provider_order_reference = trim\(p_order_id\)/);
  assert.match(functionBody, /payment\.payment_reference = trim\(p_cf_payment_id\)/);
  assert.match(functionBody, /submitted\.provider_refund_id = trim\(p_merchant_refund_id\)/);
  assert.match(functionBody, /if v_match_count <> 1 then/);
  assert.doesNotMatch(functionBody, /return .*tenant_id/i);
});

test('refund amount, currency, approved history and provider identity are checked before settlement', () => {
  assert.match(functionBody, /v_match\.amount_paise is distinct from p_amount_paise/);
  assert.match(functionBody, /v_match\.currency is distinct from p_currency/);
  assert.match(functionBody, /event_type = 'refund_requested'/);
  assert.match(functionBody, /event_type = 'refund_approved'/);
  assert.match(functionBody, /v_provider_id_conflict/);
  assert.match(functionBody, /p_provider_refund_id/);
});

test('Cashfree statuses map only documented pending and terminal states', () => {
  assert.match(migration, /'SUCCESS', 'PENDING', 'PENDING_APPROVAL', 'CANCELLED', 'ONHOLD', 'REJECTED'/);
  assert.match(functionBody, /p_refund_status in \('PENDING', 'PENDING_APPROVAL', 'ONHOLD'\)/);
  assert.match(functionBody, /v_outcome := 'applied_success'/);
  assert.match(functionBody, /v_outcome := 'applied_failure'/);
  assert.doesNotMatch(functionBody, /p_refund_status = 'FAILED'/);
});

test('provider evidence is append-only, hash-idempotent and never stores raw payloads', () => {
  assert.match(migration, /payload_sha256 text not null check \(payload_sha256 ~ '\^\[0-9a-f\]\{64\}\$'\)/);
  assert.match(functionBody, /'cashfree-refund-webhook:' \|\| p_payload_sha256/);
  assert.match(migration, /unique \(tenant_id, idempotency_key\)/);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /force row level security/i);
  assert.match(migration, /revoke all on table public\\.billing_refund_provider_events from public, anon, authenticated, service_role/i);
  assert.doesNotMatch(migration, /grant select on table public\\.billing_refund_provider_events to service_role/i);
  assert.match(migration, /billing_refund_provider_events_append_only/);
  assert.doesNotMatch(migration, /\braw_body\b|\bpayload_json\b|\braw_payload\b/i);
});

test('provider outcomes do not impersonate a human actor', () => {
  assert.match(migration, /alter column actor_id drop not null/i);
  assert.match(migration, /event_source text not null default 'workspace_owner'/);
  assert.match(migration, /event_source = 'cashfree_webhook' and actor_id is null/);
  assert.match(functionBody, /null, trim\(p_merchant_refund_id\), 'cashfree_webhook'/);
});

test('postflight contains read-only privilege, RLS and append-only checks', () => {
  assert.match(postflight, /^\s*-- READ-ONLY/m);
  assert.match(postflight, /has_function_privilege/);
  assert.match(postflight, /has_table_privilege/);
  assert.match(postflight, /relforcerowsecurity/);
  assert.match(postflight, /append_only_trigger_enabled/);
  assert.doesNotMatch(postflight, /^\s*(insert|update|delete|alter|create|drop|truncate)\b/im);
});
