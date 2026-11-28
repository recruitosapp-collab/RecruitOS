import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261129010000_recruitos_interview_registry_detail_read.sql', import.meta.url);

test('interview detail RPC is tenant-scoped, SECURITY DEFINER and service-role-only', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /recruitos_get_interview_registry_record\s*\(\s*p_tenant_id\s+uuid\s*,\s*p_record_id\s+text\s*,\s*p_include_candidate_pii\s+boolean/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path\s*=\s*pg_catalog\s*,\s*pg_temp/i);
  assert.match(sql, /coalesce\s*\(\s*auth\.role\(\)\s*,\s*''\s*\)\s*<>\s*'service_role'/i);
  assert.match(sql, /where\s+tenant_id\s*=\s*p_tenant_id/i);
  assert.match(sql, /from public\.agencies[\s\S]*?for share/i);
  assert.match(sql, /from public\.workspace_stores[\s\S]*?for share/i);
});

test('interview detail RPC reconciles the full workspace ID set and exact record projection', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /count\s*\(\s*distinct\s+nullif\(btrim\(item\.value->>'id'\)/i);
  assert.match(sql, /v_registry_count\s*<>\s*v_workspace_count/i);
  assert.match(sql, /v_row\.candidate_record_id\s+is distinct from/i);
  assert.match(sql, /v_row\.start_at_utc\s+is distinct from/i);
  assert.match(sql, /v_row\.updated_by\s+is distinct from/i);
  assert.match(sql, /projection_ready',\s*false/i);
});

test('interview detail RPC reconciles append-only event history and returns metadata only', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /public\.interview_events/i);
  assert.match(sql, /from_snapshot/i);
  assert.match(sql, /to_snapshot/i);
  assert.match(sql, /changed_fields/i);
  assert.match(sql, /'eventId'[\s\S]*?'changedFields'[\s\S]*?'occurredAt'/i);
  const output = sql.slice(sql.indexOf('select coalesce(jsonb_agg(jsonb_build_object('), sql.indexOf("return jsonb_build_object('rows', jsonb_build_array(v_record)"));
  assert.ok(output.length > 0);
  assert.doesNotMatch(output, /'actorName'|'actorId'|'reason'|'from'|'to'/i);
});

test('candidate name is returned only through the explicit PII switch', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /if\s+p_include_candidate_pii\s+then[\s\S]*?jsonb_build_object\(\s*'candidate'/i);
  assert.match(sql, /p_include_candidate_pii\s+is null/i);
  assert.match(sql, /revoke all on function public\.recruitos_get_interview_registry_record/i);
  assert.match(sql, /grant execute on function public\.recruitos_get_interview_registry_record[\s\S]*?to service_role/i);
});

test('only an empty incomplete projection marker can activate compatibility fallback', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /jsonb_build_object\(\s*'rows'\s*,\s*'\[\]'::jsonb\s*,\s*'total'\s*,\s*0\s*,\s*'projection_ready'\s*,\s*false/i);
  assert.match(sql, /if\s+v_workspace_count\s*<>\s*v_unique_count/i);
});
