import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127060000_recruitos_candidate_registry.sql', import.meta.url), 'utf8');
const preflight = readFileSync(new URL('../supabase/verification/candidate_registry_preflight.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/candidate_registry_postflight.sql', import.meta.url), 'utf8');

test('candidate registry migration creates tenant-scoped normalized profile and child tables', () => {
  for (const table of ['candidates', 'candidate_skills', 'candidate_employments', 'candidate_education', 'candidate_events']) {
    assert.match(migration, new RegExp('create table if not exists public\\.' + table + '\\b', 'i'));
    assert.match(migration, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
    assert.match(migration, new RegExp('revoke all on table public\\.' + table + ' from public, anon, authenticated, service_role', 'i'));
  }
});

test('candidate identity, event immutability and submission foreign keys are enforced', () => {
  assert.match(migration, /candidates_immutable_identity/i);
  assert.match(migration, /candidate_events_append_only/i);
  assert.match(migration, /submissions_candidate_registry_fk[\s\S]*?not valid/i);
  assert.match(migration, /pipeline_events_candidate_registry_fk[\s\S]*?not valid/i);
  assert.match(migration, /candidates_email_unique/i);
  assert.match(migration, /candidates_record_code_unique/i);
});

test('atomic workflow RPC composes profile and pipeline writes under one workspace CAS', () => {
  assert.match(migration, /recruitos_record_candidate_workflow/i);
  assert.match(migration, /recruitos_record_candidate_pipeline\(/i);
  assert.match(migration, /p_expected_workspace/);
  assert.match(migration, /p_candidate_events/);
  assert.match(migration, /field-name-only/i);
  assert.match(migration, /service-role only/i);
});

test('candidate profile functions pin SECURITY DEFINER search paths', () => {
  for (const name of ['recruitos_guard_candidate_identity', 'recruitos_reject_candidate_event_mutation', 'recruitos_record_candidate_workflow']) {
    assert.match(migration, new RegExp('create or replace function public\\\\.' + name + '[\\\\s\\\\S]*?set search_path = pg_catalog, pg_temp', 'i'));
  }
  assert.doesNotMatch(migration, /set search_path = public, pg_temp/i);
});

test('rollout scripts are read-only and preserve legacy reconciliation gate', () => {
  assert.match(preflight, /READ ONLY/i);
  assert.match(preflight, /duplicate_record_code_groups/i);
  assert.match(preflight, /duplicate_email_groups/i);
  assert.match(preflight, /orphan_submission_candidate_references/i);
  assert.match(preflight, /orphan_pipeline_event_candidate_references/i);
  assert.match(postflight, /READ ONLY/i);
  assert.match(postflight, /convalidated/i);
  assert.doesNotMatch(preflight + postflight, /\b(insert|update|delete|alter|drop)\s+(into|table|from|column|constraint)?\b/i);
});
