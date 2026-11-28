import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261128190000_recruitos_submission_registry_read_api.sql', import.meta.url);

test('submission registry read RPC is tenant-scoped, bounded and service-role only', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /create or replace function public\.recruitos_list_submission_registry\(/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = pg_catalog, pg_temp/i);
  assert.match(sql, /auth\.role\(\).*service_role/is);
  assert.match(sql, /where s\.tenant_id = p_tenant_id/i);
  assert.match(sql, /p_limit < 1 or p_limit > 50/i);
  assert.match(sql, /p_offset < 0 or p_offset > 500000/i);
  assert.match(sql, /for share/i);
  assert.match(sql, /projection_ready/i);
  assert.match(sql, /revoke all on function public\.recruitos_list_submission_registry/i);
  assert.match(sql, /grant execute on function public\.recruitos_list_submission_registry[\s\S]*to service_role/i);
});

test('submission registry reconciliation compares all IDs and persisted lifecycle fields before paging', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  for (const field of [
    'candidate_record_id', 'requirement_record_id', 'client_record_id',
    'recruiter_id', 'vendor_id', 'submitted_at', 'created_at', 'updated_at',
    'created_by', 'updated_by', 'version', 'server_created',
  ]) assert.ok(sql.includes(field), 'missing reconciliation field ' + field);
  assert.match(sql, /v_workspace_count = v_registry_count/i);
  assert.match(sql, /v_workspace_event_count = v_registry_event_count/i);
  assert.match(sql, /from public\\.pipeline_events e/i);
  assert.match(sql, /e\\.actor_name is not distinct from item\\.value ->> 'actor_name'/i);
  assert.match(sql, /not exists \([\s\S]*from public\.submissions s[\s\S]*not exists/i);
  assert.match(sql, /order by s\.updated_at desc nulls last, s\.submission_id asc/i);
});

test('submission public projection omits candidate names and free-text candidate indexes', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /'candidateId', s\.candidate_record_id/i);
  assert.doesNotMatch(sql, /'candidateName'/i);
  assert.doesNotMatch(sql, /to_tsvector|plainto_tsquery/i);
});
