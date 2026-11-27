import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127071000_recruitos_candidate_registry_search_security.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/candidate_registry_security_postflight.sql', import.meta.url), 'utf8');

test('candidate registry functions use pinned SECURITY DEFINER search paths and service-role-only RPC grants', () => {
  for (const name of ['recruitos_guard_candidate_identity', 'recruitos_reject_candidate_event_mutation', 'recruitos_record_candidate_workflow', 'recruitos_list_candidate_registry']) {
    assert.match(migration, new RegExp('alter function public\\.' + name + '[\\s\\S]*?set search_path = pg_catalog, pg_temp', 'i'));
  }
  assert.match(migration, /revoke all on function public\.recruitos_record_candidate_workflow[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function public\.recruitos_record_candidate_workflow[\s\S]*to service_role/i);
  assert.match(migration, /grant execute on function public\.recruitos_list_candidate_registry[\s\S]*to service_role/i);
  assert.match(postflight, /has_function_privilege\('anon'/i);
  assert.match(postflight, /has_function_privilege\('authenticated'/i);
});

test('candidate search predicates are backed by matching GIN expression indexes', () => {
  assert.match(migration, /candidates_search_document_gin_idx[\s\S]*using gin/i);
  assert.match(migration, /candidate_skills_search_document_gin_idx[\s\S]*using gin/i);
  assert.equal((migration.match(/to_tsvector\('simple'::regconfig/g) || []).length >= 4, true);
  assert.match(migration, /plainto_tsquery\('simple', v_query\)/i);
});
