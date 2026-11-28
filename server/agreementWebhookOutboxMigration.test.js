import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const sql = await readFile(new URL('supabase/migrations/20261129080000_recruitos_agreement_webhook_outbox.sql', root), 'utf8');

test('agreement outbox is transactional, tenant-scoped and idempotent', () => {
  assert.match(sql, /after insert or update on public\.agreements/i);
  assert.match(sql, /recruitos_enqueue_webhook_event/);
  assert.match(sql, /new\.tenant_id/);
  assert.match(sql, /new\.agreement_id/);
  assert.match(sql, /agreement-row:/);
  assert.match(sql, /ws:%/);
  assert.match(sql, /attempt_count = 0/);
  assert.match(sql, /created_at = transaction_timestamp\(\)/);
  assert.match(sql, /recruitos_emit_agreement_workspace_changes/);
});

test('agreement outbox covers create, update and status transitions in both write orderings', () => {
  assert.match(sql, /agreement\.created/);
  assert.match(sql, /agreement\.updated/);
  assert.match(sql, /agreement\.status_changed/);
  assert.match(sql, /If the normalized row trigger ran first[\s\S]*agreement-row:%/);
  assert.match(sql, /workspace-first path[\s\S]*replace it/);
  assert.match(sql, /recruitos_workspace_webhook_outbox_trigger/);
});

test('both agreement webhook payload paths exclude private client, document, actor and snapshot data', () => {
  const genericStart = sql.indexOf('v_payload := jsonb_build_object');
  const genericEnd = sql.indexOf(');', sql.indexOf("'changed_fields'", genericStart));
  const generic = sql.slice(genericStart, genericEnd + 2);
  const rowStart = sql.indexOf('v_payload := jsonb_build_object', sql.indexOf('recruitos_agreement_row_webhook_outbox_trigger'));
  const rowEnd = sql.indexOf(');', sql.indexOf("'changed_fields'", rowStart));
  const row = sql.slice(rowStart, rowEnd + 2);
  for (const block of [generic, row]) {
    assert.doesNotMatch(block, /client_address|client_gstin|document_asset|document_id|source_snapshot|actor_id|actor_name|event_snapshot|notes/i);
    assert.match(block, /client_id/);
    assert.match(block, /changed_fields/);
  }
  assert.match(row, /approved_at/);
  assert.match(sql, /'approved_at'/);
});

test('agreement trigger functions pin search_path and revoke direct execution', () => {
  assert.equal((sql.match(/set search_path = pg_catalog, pg_temp/gi) || []).length >= 3, true);
  assert.match(sql, /revoke all on function public\.recruitos_agreement_row_webhook_outbox_trigger\(\)[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(sql, /revoke all on function public\.recruitos_workspace_webhook_outbox_trigger\(\)[\s\S]*from public, anon, authenticated, service_role/i);
});
