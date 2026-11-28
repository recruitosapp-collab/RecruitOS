import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261129020000_recruitos_interview_webhook_outbox.sql', import.meta.url);

test('interview event trigger emits a tenant-scoped event in the same transaction', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /create trigger recruitos_interview_event_webhook_outbox\s+after insert on public\.interview_events/i);
  assert.match(sql, /perform public\.recruitos_enqueue_webhook_event\(\s*new\.tenant_id/i);
  assert.match(sql, /'interview-event:'\s*\|\|\s*new\.event_id::text/i);
  assert.match(sql, /set search_path\s*=\s*pg_catalog\s*,\s*pg_temp/i);
});

test('interview lifecycle actions map to the registered scheduled, completed and updated events', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /new\.action\s*=\s*'scheduled'[\s\S]*?'interview\.scheduled'/i);
  assert.match(sql, /'interview\.completed'/i);
  assert.match(sql, /'interview\.updated'/i);
});

test('webhook payload contains stable IDs and non-PII lifecycle fields only', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  const start = sql.indexOf('v_payload := jsonb_build_object(');
  const end = sql.indexOf(');', start);
  const payload = sql.slice(start, end);
  for (const field of ['record_code', 'candidate_id', 'requirement_id', 'client_id', 'changed_fields', 'status', 'outcome', 'round', 'date']) {
    assert.ok(payload.includes("'" + field + "'"), 'missing safe webhook field ' + field);
  }
  for (const field of ['candidate_name', 'email', 'phone', 'feedback', 'meeting_link', 'actor_id', 'actor_name', 'reason']) {
    assert.equal(payload.includes("'" + field + "'"), false, 'private field leaked: ' + field);
  }
});

test('precise event replaces a same-transaction generic compatibility event without duplicate deliveries', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /e\.created_at\s*=\s*transaction_timestamp\(\)/i);
  assert.match(sql, /e\.idempotency_key\s+like\s+'ws:%'/i);
  assert.match(sql, /delete from public\.recruitos_webhook_deliveries[\s\S]*?delete from public\.recruitos_webhook_events/i);
  assert.match(sql, /interview-event:/i);
});

test('workspace compatibility trigger emits a generic event only when no new persisted interview event exists', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /recruitos_emit_interview_workspace_changes\(new\.tenant_id/i);
  assert.match(sql, /from public\.interview_events e[\s\S]*?e\.event_id::text\s*=\s*history\.value->>'id'[\s\S]*?interview-event:/i);
  assert.match(sql, /v_idempotency_key\s*:=\s*'ws:'/i);
  assert.doesNotMatch(sql, /recruitos_emit_webhook_array_changes\(new\.tenant_id,\s*new\.updated_at,\s*'Interview'/i);
});

test('trigger helpers are SECURITY DEFINER with pinned search_path and no direct client execution', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.equal((sql.match(/security definer/gi) || []).length, 3);
  assert.match(sql, /revoke all on function public\.recruitos_emit_interview_workspace_changes[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(sql, /revoke all on function public\.recruitos_interview_event_webhook_outbox_trigger[\s\S]*from public, anon, authenticated, service_role/i);
});
