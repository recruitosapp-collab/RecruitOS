import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const migration = await readFile(new URL('supabase/migrations/20261129100000_recruitos_payment_webhook_outbox.sql', root), 'utf8');
const preflight = await readFile(new URL('supabase/verification/payment_webhook_outbox_preflight.sql', root), 'utf8');
const postflight = await readFile(new URL('supabase/verification/payment_webhook_outbox_postflight.sql', root), 'utf8');
const rollback = await readFile(new URL('supabase/verification/payment_webhook_outbox_rollback.sql', root), 'utf8');

test('payment lifecycle trigger emits registered receipt and void events from append-only payment_events', () => {
  assert.match(migration, /after insert on public\.payment_events/i);
  assert.match(migration, /new\.action = 'recorded'[\s\S]*collection\.received/);
  assert.match(migration, /new\.action = 'voided'[\s\S]*collection\.voided/);
  assert.match(migration, /new\.tenant_id/);
  assert.match(migration, /new\.event_id/);
  assert.match(migration, /payment-event:/);
  assert.match(migration, /recruitos_enqueue_webhook_event/);
});

test('payment payload is minimized and excludes actor, reason, client name and receipt document details', () => {
  const start = migration.indexOf('jsonb_build_object(', migration.indexOf('recruitos_payment_event_webhook_outbox_trigger'));
  const end = migration.indexOf('\n    )', start);
  const payload = migration.slice(start, end + 6);
  for (const field of ['amount_minor', 'currency', 'payment_method', 'received_on', 'invoice_ids', 'occurred_at']) {
    assert.match(payload, new RegExp("'" + field + "'"));
  }
  assert.doesNotMatch(payload, /actor_id|client_name|reason|receipt_document|source_snapshot|event_snapshot/i);
});

test('event-first ordering excludes payment-backed receipts from the generic workspace event producer', () => {
  assert.match(migration, /where not exists \([\s\S]*from public\.payment_events pe[\s\S]*pe\.tenant_id = p_tenant_id[\s\S]*pe\.payment_id = coalesce\(entry\.value->>'id', entry\.value->>'paymentId'\)/);
  assert.match(migration, /recruitos_emit_collection_workspace_changes\(new\.tenant_id/);
  assert.match(migration, /pe\.action = 'recorded' and p\.created_by = 'legacy-import'/);
  assert.match(migration, /if v_payment\.created_by = 'legacy-import' then return new/);
});

test('workspace-first ordering replaces only same-transaction generic events before any delivery attempt', () => {
  assert.match(migration, /e\.created_at = transaction_timestamp\(\)/);
  assert.match(migration, /e\.idempotency_key like 'ws:%'/);
  assert.match(migration, /d\.attempt_count <> 0 or d\.status <> 'pending' or d\.claim_token is not null/);
  assert.match(migration, /recruitos_webhook_delivery_attempts a/);
  assert.match(migration, /delete from public\.recruitos_webhook_deliveries/);
  assert.match(migration, /delete from public\.recruitos_webhook_events/);
});

test('event registry, enqueue allowlist and table constraint include collection.voided', () => {
  assert.match(migration, /'collection\.received', 'collection\.voided'/);
  assert.match(migration, /recruitos_webhook_event_type_check/);
});

test('security helpers are pinned and trigger functions are not directly executable', () => {
  assert.equal((migration.match(/set search_path = pg_catalog, pg_temp/gi) || []).length >= 4, true);
  assert.match(migration, /revoke all on function public\.recruitos_payment_event_webhook_outbox_trigger\(\)[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /revoke all on function public\.recruitos_emit_collection_workspace_changes/);
  assert.match(migration, /revoke all on function public\.recruitos_workspace_webhook_outbox_trigger/);
});

test('verification scripts are read-only and rollback refuses to remove persisted void events', () => {
  assert.doesNotMatch(preflight + postflight, /\b(insert|update|delete|truncate|alter|drop)\b/i);
  assert.match(postflight, /collection_voided_event_registered/);
  assert.match(postflight, /has_function_privilege/);
  assert.match(rollback, /DISPOSABLE STAGING ONLY/);
  assert.match(rollback, /collection\.voided/);
  assert.match(rollback, /reset the disposable staging database/i);
});
