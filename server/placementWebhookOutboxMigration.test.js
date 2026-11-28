import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const sql = await readFile(new URL('supabase/migrations/20261129060000_recruitos_placement_webhook_outbox.sql', root), 'utf8');

test('placement row trigger emits registered lifecycle events in the placement transaction', () => {
  assert.match(sql, /after insert or update on public\.placements/i);
  assert.match(sql, /placement\.created/);
  assert.match(sql, /placement\.updated/);
  assert.match(sql, /placement\.joined/);
  assert.match(sql, /recruitos_enqueue_webhook_event/);
  assert.match(sql, /recruitos_enqueue_webhook_event\\(uuid,uuid,uuid,text,text,text,text,jsonb\\)/);
  assert.match(sql, /p_tenant_id, null::uuid, v_event_id/);
  assert.match(sql, /new\.tenant_id, null::uuid, v_event_id/);
  assert.match(sql, /placement-row:/);
});

test('workspace-first and event-first orderings suppress the generic duplicate', () => {
  assert.match(sql, /idempotency_key like 'placement-row:%'/);
  assert.match(sql, /idempotency_key like 'ws:%'/);
  assert.match(sql, /attempt_count = 0/);
  assert.match(sql, /delete from public\.recruitos_webhook_events/);
});

test('webhook payloads contain identifiers and safe lifecycle metadata, not candidate or actor PII', () => {
  assert.match(sql, /'candidate_id'/);
  assert.match(sql, /'client_id'/);
  assert.match(sql, /'changed_fields'/);
  assert.doesNotMatch(sql, /'candidate_name'\s*,/i);
  assert.doesNotMatch(sql, /'recruiter_name'\s*,/i);
  assert.doesNotMatch(sql, /'vendor_name'\s*,/i);
  assert.doesNotMatch(sql, /'actor_name'\s*,/i);
  assert.doesNotMatch(sql, /'resolution_notes'\s*,/i);
  assert.doesNotMatch(sql, /'offered_ctc_minor'\s*,|'placement_fee_minor'\s*,/i);
});

test('only actual allowlisted field changes produce placement events', () => {
  assert.match(sql, /v_old->fields\\.field_name is distinct from v_new->fields\\.field_name/);
  assert.match(sql, /v_old_snapshot->fields\\.field_name is distinct from/);
  assert.match(sql, /jsonb_array_length\\(v_changed_fields\\) = 0/);
});

test('trigger helpers are pinned and not directly executable by application roles', () => {
  assert.match(sql, /set search_path = pg_catalog, pg_temp/i);
  assert.match(sql, /revoke all on function public\.recruitos_emit_placement_workspace_changes/);
  assert.match(sql, /revoke all on function public\.recruitos_placement_row_webhook_outbox_trigger/);
  assert.match(sql, /revoke all on function public\.recruitos_workspace_webhook_outbox_trigger/);
});
