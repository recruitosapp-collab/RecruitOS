import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127070000_recruitos_requirement_registry_read_api.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/requirement_registry_read_postflight.sql', import.meta.url), 'utf8');

test('requirement read RPC is tenant-scoped, service-role-only and fixed-search-path', () => {
  assert.match(migration, /p_tenant_id uuid/);
  assert.match(migration, /auth\.role\(\)[\s\S]*service_role/);
  assert.match(migration, /security definer[\s\S]*set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /where r\.tenant_id = p_tenant_id/);
  assert.match(migration, /from public\.agencies where id = p_tenant_id for share/i);
  assert.match(migration, /revoke all on function public\.recruitos_list_requirement_registry[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function public\.recruitos_list_requirement_registry[\s\S]*to service_role/i);
});

test('requirement read RPC validates status, priority, identifiers, dates and pagination bounds', () => {
  assert.match(migration, /char_length\(v_query\) > 120/);
  assert.match(migration, /p_limit > 50/);
  assert.match(migration, /p_offset > 500000/);
  assert.match(migration, /v_status not in \([\s\S]*'Cancelled'/);
  assert.match(migration, /v_priority not in \('High', 'Medium', 'Low'\)/);
  assert.match(migration, /char_length\(coalesce\(v_client_id, ''\)\) > 128/);
  assert.match(migration, /p_due_from > p_due_to/);
});

test('requirement search uses a GIN full-text index and bounded filter indexes', () => {
  assert.match(migration, /requirements_tenant_search_read_idx[\s\S]*using gin/i);
  assert.match(migration, /to_tsvector\([\s\S]*skills::text[\s\S]*\)/);
  assert.match(migration, /@@ v_tsquery/);
  for (const name of [
    'requirements_tenant_updated_read_idx',
    'requirements_tenant_status_updated_read_idx',
    'requirements_tenant_priority_updated_read_idx',
    'requirements_tenant_client_updated_read_idx',
    'requirements_tenant_recruiter_updated_read_idx',
    'requirements_tenant_manager_updated_read_idx',
    'requirements_tenant_due_read_idx',
  ]) assert.ok(migration.includes(name), 'missing index ' + name);
});

test('read RPC rejects partial legacy projections instead of hiding requirements', () => {
  assert.match(migration, /v_workspace_count = v_registry_count/);
  assert.match(migration, /requirement workspace snapshot is missing/);
  assert.match(migration, /'projection_ready', false/);
  assert.match(migration, /requirement_id = trim\(item\.requirement ->> 'id'\)/);
});

test('requirement list uses deterministic ordering and tenant-scoped workflow counts', () => {
  assert.match(migration, /order by r\.updated_at desc nulls last, r\.requirement_id asc/);
  assert.match(migration, /limit p_limit offset p_offset/);
  assert.match(migration, /s\.tenant_id = r\.tenant_id[\s\S]*s\.requirement_record_id = r\.requirement_id/);
  assert.match(migration, /i\.tenant_id = r\.tenant_id[\s\S]*i\.requirement_record_id = r\.requirement_id/);
});

test('postflight is read-only and verifies function grants, fixed search path and indexes', () => {
  assert.match(postflight, /pg_proc/);
  assert.match(postflight, /prosecdef/);
  assert.match(postflight, /service_role_execute/);
  assert.match(postflight, /anon_execute/);
  assert.match(postflight, /authenticated_execute/);
  assert.match(postflight, /pg_indexes/);
  const executableLines = postflight.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('--'));
  assert.equal(executableLines.some((line) => /^(insert|update|delete|truncate|alter|create|drop)\b/i.test(line)), false);
});
