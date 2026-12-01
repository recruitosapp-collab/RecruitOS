import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(
  new URL('../supabase/migrations/20261201160000_recruitos_billing_refund_terminal_source_guard.sql', import.meta.url),
  'utf8',
);
const ledgerMigration = readFileSync(
  new URL('../supabase/migrations/20261130180000_recruitos_billing_refund_ledger.sql', import.meta.url),
  'utf8',
);
const webhookMigration = readFileSync(
  new URL('../supabase/migrations/20261201100000_recruitos_cashfree_refund_webhook_reconciliation.sql', import.meta.url),
  'utf8',
);
const postflight = readFileSync(
  new URL('../supabase/verification/billing_refund_terminal_source_guard_postflight.sql', import.meta.url),
  'utf8',
);
const functionBody = migration.match(
  /create or replace function public\\.recruitos_enforce_billing_refund_event_source\\(\\)[\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;/i,
)?.[1] || '';

test('terminal refund success and failure require Cashfree webhook provenance and no human actor', () => {
  assert.match(functionBody, /new\\.event_type in \\('refund_succeeded', 'refund_failed'\\)/);
  assert.match(functionBody, /new\\.event_source is distinct from 'cashfree_webhook'/);
  assert.match(functionBody, /new\\.actor_id is not null/);
  assert.match(functionBody, /new\\.provider_refund_id is null/);
});

test('all interactive refund transitions require workspace Owner provenance', () => {
  assert.match(functionBody, /new\\.event_source is distinct from 'workspace_owner'/);
  assert.match(functionBody, /new\\.actor_id is null/);
  assert.match(migration, /security invoker\\s+set search_path = pg_catalog, pg_temp/i);
});

test('the provenance guard is installed as a database BEFORE INSERT trigger', () => {
  assert.match(migration, /create trigger billing_refund_events_source_guard[\\s\\S]*?before insert on public\\.billing_refund_events/i);
  assert.match(migration, /execute function public\\.recruitos_enforce_billing_refund_event_source\\(\\)/i);
  assert.match(migration, /revoke all on function public\\.recruitos_enforce_billing_refund_event_source\\(\\)[\\s\\S]*?from public, anon, authenticated, service_role/i);
});

test('the generic Owner RPC cannot impersonate the signed webhook terminal path', () => {
  const genericRpc = ledgerMigration.match(
    /create or replace function public\\.recruitos_apply_billing_refund_event\\([\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;/i,
  )?.[1] || '';
  assert.match(genericRpc, /p_event_type in \\('refund_succeeded', 'refund_failed'\\)/);
  assert.match(genericRpc, /p_actor_id/);
  assert.match(genericRpc, /insert into public\\.billing_refund_events[\\s\\S]*?p_event_type[\\s\\S]*?p_actor_id/);
  assert.match(functionBody, /new\\.event_type in \\('refund_succeeded', 'refund_failed'\\)/);
  assert.match(functionBody, /new\\.event_source is distinct from 'cashfree_webhook'/);
});

test('the signed webhook RPC inserts terminal events with null actor and Cashfree source', () => {
  const webhookRpc = webhookMigration.match(
    /create or replace function public\\.recruitos_reconcile_cashfree_refund_webhook\\([\\s\\S]*?as \\$\\$([\\s\\S]*?)\\$\\$;/i,
  )?.[1] || '';
  assert.match(webhookRpc, /refund_succeeded/);
  assert.match(webhookRpc, /refund_failed/);
  assert.match(webhookRpc, /null, trim\\(p_merchant_refund_id\\), 'cashfree_webhook'/);
});

test('postflight is read-only and reports historical source anomalies and trigger readiness', () => {
  assert.match(postflight, /^\\s*-- READ-ONLY/m);
  assert.match(postflight, /historical_terminal_source_anomalies/);
  assert.match(postflight, /historical_owner_source_anomalies/);
  assert.match(postflight, /source_guard_trigger_enabled/);
  assert.match(postflight, /pg_catalog\\.pg_trigger/);
  assert.doesNotMatch(postflight, /^\\s*(insert|update|delete|alter|create|drop|truncate)\\b/im);
});
