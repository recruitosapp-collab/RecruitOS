import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127072000_recruitos_candidate_workflow_composition.sql', import.meta.url), 'utf8');
const registryMigration = readFileSync(new URL('../supabase/migrations/20261127060000_recruitos_candidate_registry.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/candidate_workflow_composition_postflight.sql', import.meta.url), 'utf8');

test('candidate and legacy pipeline/interview SECURITY DEFINER functions use pinned search paths', () => {
  for (const name of [
    'recruitos_guard_submission_mutation',
    'recruitos_reject_pipeline_event_mutation',
    'recruitos_record_candidate_pipeline',
    'recruitos_guard_interview_mutation',
    'recruitos_reject_interview_event_mutation',
    'recruitos_record_recruitment_workflow',
    'recruitos_record_candidate_workflow',
  ]) {
    const pattern = new RegExp('alter function public\\.' + name + '\\([\\s\\S]*?set search_path = pg_catalog, pg_temp', 'i');
    assert.match(migration, pattern, name + ' must use pg_catalog, pg_temp');
  }
  assert.match(registryMigration, /set search_path = pg_catalog, pg_temp/gi);
  assert.doesNotMatch(registryMigration, /set search_path = public, pg_temp/i);
});

test('candidate plus interview composition uses one tenant snapshot and avoids duplicate pipeline/audit writes', () => {
  assert.match(migration, /recruitos_record_candidate_recruitment_workflow/);
  assert.match(migration, /recruitos_record_candidate_workflow\([\s\S]*?p_candidates[\s\S]*?p_candidate_events[\s\S]*?p_submissions[\s\S]*?p_pipeline_events/i);
  assert.match(migration, /recruitos_record_recruitment_workflow\([\s\S]*?p_workspace, p_workspace, '\[\]'::jsonb, '\[\]'::jsonb, '\[\]'::jsonb/i);
  assert.match(migration, /exception when serialization_failure/i);
  assert.match(migration, /candidate registry compare-and-swap conflict/i);
});

test('candidate plus placement composition atomically includes interviews, guarantees and recruiter incentives', () => {
  assert.match(migration, /recruitos_record_candidate_placement_workflow/);
  assert.match(migration, /recruitos_record_placement_workflow\([\s\S]*?p_placements[\s\S]*?p_offer_documents[\s\S]*?p_guarantees[\s\S]*?p_recruiter_incentives[\s\S]*?p_recruiter_incentive_events/i);
  assert.match(migration, /p_expected_workspace/);
  assert.match(migration, /p_workspace, p_workspace/);
  assert.match(migration, /exception when serialization_failure/i);
  assert.match(migration, /roll back the candidate projection/i);
});

test('composition RPCs are service-role-only and have exact overload grants', () => {
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/i);
  assert.match(migration, /revoke all on function public\.recruitos_record_candidate_recruitment_workflow/i);
  assert.match(migration, /grant execute on function public\.recruitos_record_candidate_recruitment_workflow[\s\S]*?to service_role/i);
  assert.match(migration, /revoke all on function public\.recruitos_record_candidate_placement_workflow/i);
  assert.match(migration, /grant execute on function public\.recruitos_record_candidate_placement_workflow[\s\S]*?to service_role/i);
});

test('postflight verifies every candidate/pipeline/interview/composition function without mutating data', () => {
  assert.match(postflight, /READ ONLY/i);
  assert.match(postflight, /recruitos_record_candidate_placement_workflow/);
  assert.match(postflight, /fixed_search_path/);
  assert.match(postflight, /execute_grants_safe/);
  assert.doesNotMatch(postflight, /\\b(insert|update|delete|alter|drop)\\s+(into|table|from|column|constraint)?\\b/i);
});
