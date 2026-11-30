import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const refund = readFileSync(new URL('../supabase/migrations/20261130180000_recruitos_billing_refund_ledger.sql', import.meta.url), 'utf8');
const invoice = readFileSync(new URL('../supabase/migrations/20261130181000_recruitos_billing_invoice_payment_registry.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/billing_invoice_refund_registry_postflight.sql', import.meta.url), 'utf8');

test('refund and invoice migrations are ordered after the current billing foundation', () => {
  assert.ok('20261130180000' < '20261130181000');
  assert.match(refund, /create table if not exists public\.billing_refund_accounts/);
  assert.match(invoice, /create table if not exists public\.billing_invoices/);
  assert.match(invoice, /create table if not exists public\.billing_payments/);
});

test('every billing registry write RPC asserts the current tenant Owner in its transaction', () => {
  assert.match(refund, /recruitos_assert_subscription_owner\(p_tenant_id, p_registered_by::text\)/);
  assert.match(refund, /recruitos_assert_subscription_owner\(p_tenant_id, p_actor_id::text\)/);
  assert.match(invoice, /recruitos_assert_subscription_owner\(p_tenant_id, p_registered_by::text\)/);
  assert.match(invoice, /recruitos_assert_subscription_owner\(p_tenant_id, p_verified_by::text\)/);
  assert.match(refund, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(invoice, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
});

test('billing registry tables are RLS-forced and service_role is read-only', () => {
  assert.match(refund, /alter table public\.billing_refund_accounts enable row level security/i);
  assert.match(refund, /alter table public\.billing_refund_accounts force row level security/i);
  assert.match(refund, /revoke all on table public\.billing_refund_accounts, public\.billing_refund_events from public, anon, authenticated, service_role/i);
  assert.match(refund, /grant select on public\.billing_refund_accounts, public\.billing_refund_events to service_role/i);
  assert.match(invoice, /alter table public\.billing_invoices force row level security/i);
  assert.match(invoice, /revoke all on table public\.billing_invoices, public\.billing_payments from public, anon, authenticated, service_role/i);
  assert.match(invoice, /grant select on public\.billing_invoices, public\.billing_payments to service_role/i);
});

test('refund state machine remains append-only, ordered and idempotent', () => {
  assert.match(refund, /billing_refund_events_idempotency_uq/);
  assert.match(refund, /billing_refund_events_transition_uq/);
  assert.match(refund, /billing_refund_events_sequence_uq/);
  assert.match(refund, /refund_requested/);
  assert.match(refund, /refund_approved/);
  assert.match(refund, /refund_submitted/);
  assert.match(refund, /refund_succeeded/);
  assert.match(refund, /refund_failed/);
  assert.match(refund, /refund_tax_reviewed/);
  assert.match(refund, /billing_refund_events_append_only/);
});

test('invoice and payment source constraints remain tenant-composite and refund FKs stay NOT VALID for reconciliation', () => {
  assert.match(invoice, /primary key \(tenant_id, id\)/);
  assert.match(invoice, /primary key \(tenant_id, invoice_id, payment_reference\)/);
  assert.match(invoice, /billing_refund_accounts_invoice_fk[\s\S]*?not valid/i);
  assert.match(invoice, /billing_refund_accounts_payment_fk[\s\S]*?not valid/i);
  assert.match(invoice, /billing_refund_accounts_source_guard/);
});

test('read-only postflight verifies Owner guards, least-privilege grants and aggregate reconciliation', () => {
  assert.match(postflight, /recruitos_assert_subscription_owner/);
  assert.match(postflight, /service_insert/);
  assert.match(postflight, /service_update/);
  assert.match(postflight, /service_delete/);
  assert.match(postflight, /refund_accounts_missing_invoice/);
  assert.match(postflight, /refund_accounts_missing_payment/);
  assert.match(postflight, /refund_accounts_mismatched_snapshot/);
  assert.match(postflight, /invoices_payment_total_mismatch/);
  assert.doesNotMatch(postflight, /^\s*(insert|update|delete|alter|drop|create)\s/im);
});
