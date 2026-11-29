import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const migration = await readFile(new URL('supabase/migrations/20261129130000_recruitos_invoice_adjustment_webhook_outbox.sql', root), 'utf8');
const preflight = await readFile(new URL('supabase/verification/invoice_webhook_outbox_preflight.sql', root), 'utf8');
const postflight = await readFile(new URL('supabase/verification/invoice_webhook_outbox_postflight.sql', root), 'utf8');
const rollback = await readFile(new URL('supabase/verification/invoice_webhook_outbox_rollback.sql', root), 'utf8');

test('invoice and adjustment history triggers enqueue precise tenant-scoped events', () => {
  assert.match(migration, /after insert on public\.invoice_events/i);
  assert.match(migration, /after insert on public\.invoice_adjustment_events/i);
  assert.match(migration, /new\.tenant_id and i\.invoice_id = new\.invoice_id/);
  assert.match(migration, /new\.tenant_id and a\.invoice_id = new\.invoice_id and a\.adjustment_id = new\.adjustment_id/);
  assert.match(migration, /invoice-event:/);
  assert.match(migration, /invoice-adjustment-event:/);
  assert.match(migration, /recruitos_enqueue_webhook_event/);
});

test('invoice event payload is financial metadata only and omits candidate/contact and private document data', () => {
  const start = migration.indexOf('jsonb_build_object(', migration.indexOf('recruitos_invoice_event_webhook_outbox_trigger'));
  const end = migration.indexOf('\n    )', start);
  const payload = migration.slice(start, end + 6);
  for (const field of ['invoice_number', 'client_id', 'agreement_id', 'currency', 'subtotal_minor', 'tax_minor', 'tds_minor', 'total_minor', 'status', 'changed_fields']) {
    assert.match(payload, new RegExp("'" + field + "'"));
  }
  assert.doesNotMatch(payload, /candidate|client_name|gstin|address|actor|document|reason|snapshot/i);
});

test('adjustment payload includes amount, kind and status but excludes free-text reason and actor', () => {
  const start = migration.indexOf('jsonb_build_object(', migration.indexOf('recruitos_invoice_adjustment_event_webhook_outbox_trigger'));
  const end = migration.indexOf('\n    )', start);
  const payload = migration.slice(start, end + 6);
  for (const field of ['invoice_id', 'adjustment_id', 'adjustment_number', 'kind', 'amount_minor', 'currency', 'status']) {
    assert.match(payload, new RegExp("'" + field + "'"));
  }
  assert.doesNotMatch(payload, /reason|actor|client_name|candidate|document/i);
});

test('event-first ordering suppresses the generic invoice event only after a precise event is persisted', () => {
  assert.match(migration, /join public\.recruitos_webhook_events we[\s\S]*we\.idempotency_key = 'invoice-event:' \|\| ie\.event_id::text[\s\S]*ie\.source_digest = md5\(v_new::text\)/);
  assert.match(migration, /perform public\.recruitos_emit_invoice_workspace_changes/);
});

test('workspace-first ordering replaces only unattempted same-transaction generic invoice deliveries', () => {
  assert.match(migration, /e\.created_at = transaction_timestamp\(\)/);
  assert.match(migration, /e\.idempotency_key like 'ws:%'/);
  assert.match(migration, /d\.attempt_count <> 0 or d\.status <> 'pending' or d\.claim_token is not null/);
  assert.match(migration, /recruitos_webhook_delivery_attempts a/);
  assert.match(migration, /delete from public\.recruitos_webhook_deliveries/);
  assert.match(migration, /delete from public\.recruitos_webhook_events/);
});

test('database event constraint, enqueue allowlist and subscription allowlist include adjustment status events', () => {
  assert.equal((migration.match(/'invoice\.adjustment\.status_changed'/g) || []).length >= 3, true);
  assert.match(migration, /recruitos_webhook_event_type_check/);
  assert.match(migration, /recruitos_create_webhook_subscription/);
});

test('trigger helpers are security-definer with pinned search paths and no direct grants', () => {
  assert.equal((migration.match(/set search_path = pg_catalog, pg_temp/gi) || []).length >= 7, true);
  assert.match(migration, /revoke all on function public\.recruitos_invoice_event_webhook_outbox_trigger\(\)[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /revoke all on function public\.recruitos_invoice_adjustment_event_webhook_outbox_trigger\(\)[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /revoke all on function public\.recruitos_replace_generic_invoice_webhook_events/);
});

test('preflight and postflight are read-only; rollback is guarded for disposable staging only', () => {
  assert.doesNotMatch(preflight + postflight, /\b(insert|update|delete|truncate|alter|drop)\b/i);
  assert.match(postflight, /adjustment_event_registered/);
  assert.match(postflight, /subscription_allowlist_registered/);
  assert.match(rollback, /DISPOSABLE STAGING ONLY/);
  assert.match(rollback, /invoice\.adjustment\.status_changed/);
  assert.match(rollback, /Reset the disposable staging database/i);
});
