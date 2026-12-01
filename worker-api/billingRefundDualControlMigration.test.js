import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  new URL('../supabase/migrations/20261201140000_recruitos_billing_refund_dual_control.sql', import.meta.url),
  'utf8',
);
const functionBody = migration.match(
  /create or replace function public\.recruitos_enforce_billing_refund_dual_control\(\)[\s\S]*?as \$\$([\s\S]*?)\$\$;/i,
)?.[1] || '';

test('refund approval is rejected when requester and approver are the same actor', () => {
  assert.match(functionBody, /new\.event_type = 'refund_approved'/);
  assert.match(functionBody, /request\.event_type = 'refund_requested'/);
  assert.match(functionBody, /v_requester_id is not distinct from new\.actor_id/);
  assert.match(functionBody, /Refund requester and approver must be different Owners/);
});

test('refund submission requires the same actor as the distinct approver', () => {
  assert.match(functionBody, /new\.event_type = 'refund_submitted'/);
  assert.match(functionBody, /approval\.event_type = 'refund_approved'/);
  assert.match(functionBody, /v_requester_id is not distinct from v_approver_id/);
  assert.match(functionBody, /new\.actor_id is distinct from v_approver_id/);
  assert.match(functionBody, /Only the approving Owner may submit the refund/);
});

test('dual-control rows are locked and scoped by tenant, invoice, payment and refund IDs', () => {
  for (const alias of ['request', 'approval']) {
    assert.match(functionBody, new RegExp(alias + '\\.tenant_id = new\\.tenant_id'));
    assert.match(functionBody, new RegExp(alias + '\\.invoice_id = new\\.invoice_id'));
    assert.match(functionBody, new RegExp(alias + '\\.payment_reference = new\\.payment_reference'));
    assert.match(functionBody, new RegExp(alias + '\\.refund_id = new\\.refund_id'));
    assert.match(functionBody, new RegExp(alias + '\\n    for key share'));
  }
});

test('trigger is database-enforced before insert and its helper is not directly executable', () => {
  assert.match(migration, /create trigger billing_refund_events_dual_control[\s\S]*?before insert on public\.billing_refund_events/i);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /revoke all on function public\.recruitos_enforce_billing_refund_dual_control\(\)[\s\S]*?from public, anon, authenticated, service_role/i);
});
