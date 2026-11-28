import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const migration = readFileSync(new URL('../supabase/migrations/20261128230000_recruitos_candidate_registry_detail_read.sql', import.meta.url), 'utf8');
const preflight = readFileSync(new URL('../supabase/verification/candidate_registry_detail_read_preflight.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/candidate_registry_detail_read_postflight.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../supabase/verification/candidate_registry_detail_read_rollback.sql', import.meta.url), 'utf8');
test('candidate detail RPC is service-role-only, search-path pinned and tenant locked', () => {
  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/i);
  assert.match(migration, /from public\.agencies where id = p_tenant_id for share/i);
  assert.match(migration, /where tenant_id = p_tenant_id and store_key = 'workspace'\s+for share/i);
  assert.match(migration, /where c\.tenant_id = p_tenant_id/i);
});
test('candidate detail reconciles full IDs, exact profile snapshot and normalized child arrays', () => {
  assert.match(migration, /count\(distinct nullif\(btrim\(item\.value->>'id'\), ''\)/i);
  assert.match(migration, /v_candidate_row\.profile_snapshot is distinct from v_expected_profile/i);
  assert.match(migration, /v_candidate->'skills' is distinct from v_skills/i);
  assert.match(migration, /v_candidate->'workHistory' is distinct from v_work_history/i);
  assert.match(migration, /v_candidate->'education' is distinct from v_education/i);
  assert.match(migration, /limit 50/i);
});
test('candidate history is metadata-only and PII is conditional', () => {
  assert.match(migration, /if p_include_pii then/i);
  assert.match(migration, /'changedFields', history\.changed_fields/i);
  assert.match(migration, /'occurredAt', history\.occurred_at/i);
  assert.doesNotMatch(migration, /'actorId'\s*,/i);
  assert.doesNotMatch(migration, /'actorName'\s*,/i);
  assert.match(migration, /grant execute on function public\.recruitos_get_candidate_registry_record\(uuid, text, boolean\)\s+to service_role/i);
});
test('preflight/postflight are read-only and rollback drops only the new function', () => {
  assert.doesNotMatch(preflight, /\b(insert|update|delete|drop|alter)\s+/i);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|drop|alter)\s+/i);
  assert.match(postflight, /to_regprocedure\('public\.recruitos_get_candidate_registry_record\(uuid,text,boolean\)'\)/i);
  assert.match(rollback, /^-- DISPOSABLE STAGING ONLY[\s\S]*drop function if exists public\.recruitos_get_candidate_registry_record\(uuid, text, boolean\);\s*$/i);
});
