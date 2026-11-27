import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127111000_recruitos_candidate_registry_read_api.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/candidate_registry_read_postflight.sql', import.meta.url), 'utf8');

test('candidate list RPC is tenant-scoped, service-role-only and fixed-search-path', () => {
  assert.match(migration, /p_tenant_id uuid/);
  assert.match(migration, /auth\.role\(\)[\s\S]*service_role/);
  assert.match(migration, /security definer[\s\S]*set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /where c\.tenant_id = p_tenant_id/);
  assert.match(migration, /for share/);
  assert.match(migration, /grant execute on function public\.recruitos_list_candidate_registry[\s\S]*to service_role/i);
  assert.match(migration, /revoke all on function public\.recruitos_list_candidate_registry[\s\S]*from public, anon, authenticated, service_role/i);
});

test('candidate list RPC bounds search, filters and pagination', () => {
  assert.match(migration, /char_length\(v_query\) > 120/);
  assert.match(migration, /p_limit > 50/);
  assert.match(migration, /p_offset > 500000/);
  assert.match(migration, /v_status not in \('Sourced', 'Screening', 'Interview', 'Offered', 'Placed', 'Rejected'\)/);
  assert.match(migration, /p_recruiter_id/);
  assert.match(migration, /p_vendor_id/);
});

test('candidate list RPC detects incomplete legacy projections instead of hiding profiles', () => {
  assert.match(migration, /v_workspace_count = v_registry_count/);
  assert.match(migration, /candidate workspace snapshot is missing/);
  assert.match(migration, /v_projection_ready :=/);
  assert.match(migration, /'projection_ready', false/);
  assert.match(migration, /candidate_record_id = trim\(item\.candidate->>'id'\)/);
});

test('candidate list search includes normalized skills and uses deterministic pagination ordering', () => {
  assert.match(migration, /public\.candidate_skills/);
  assert.match(migration, /strpos\(lower\(s\.skill_label\), v_query\)/);
  assert.match(migration, /order by c\.created_at desc nulls last, c\.candidate_record_id asc/);
  assert.match(migration, /limit p_limit offset p_offset/);
});

test('candidate read postflight is read-only and checks function grants and security', () => {
  assert.match(postflight, /pg_proc/);
  assert.match(postflight, /prosecdef/);
  assert.match(postflight, /service_role_execute/);
  assert.match(postflight, /anon_execute/);
  assert.match(postflight, /authenticated_execute/);
  assert.match(postflight, /pg_indexes/);
  assert.match(postflight, /read_only_body/);
  const executableLines = postflight.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('--'));
  assert.equal(executableLines.some((line) => /^(insert|update|delete|truncate)\b/i.test(line)), false);
});
