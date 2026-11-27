import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127110000_recruitos_candidate_registry.sql', import.meta.url), 'utf8');
const preflight = readFileSync(new URL('../supabase/verification/candidate_registry_preflight.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/candidate_registry_postflight.sql', import.meta.url), 'utf8');
const guardrails = readFileSync(new URL('../supabase/migrations/20261127111500_recruitos_candidate_registry_guardrails.sql', import.meta.url), 'utf8');

test('candidate registry creates tenant-keyed profile and child tables with RLS and no direct grants', () => {
  for (const table of ['candidates', 'candidate_skills', 'candidate_employments', 'candidate_education', 'candidate_events']) {
    assert.match(migration, new RegExp('create table if not exists public\\.' + table + '\\b', 'i'));
    assert.match(migration, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
    assert.match(migration, new RegExp('revoke all on table public\\.' + table + ' from public, anon, authenticated, service_role', 'i'));
  }
});

test('candidate and pipeline foreign keys are tenant-composite and NOT VALID for legacy reconciliation', () => {
  assert.match(migration, /submissions_candidate_registry_fk[\s\S]*?foreign key \(tenant_id, candidate_record_id\)[\s\S]*?not valid/i);
  assert.match(migration, /pipeline_events_candidate_registry_fk[\s\S]*?foreign key \(tenant_id, candidate_record_id\)[\s\S]*?not valid/i);
  assert.match(migration, /references public\.candidates \(tenant_id, candidate_record_id\)[\s\S]*?deferrable initially deferred not valid/i);
});

test('candidate identity and event history are protected by immutable and append-only triggers', () => {
  assert.match(migration, /candidates_immutable_identity/i);
  assert.match(migration, /candidate_events_append_only/i);
  assert.match(migration, /cannot be deleted; preserve profile and submission history/i);
  assert.match(migration, /candidate events are append-only/i);
});

test('workspace-store projection trigger keeps candidate profile and child rows in the existing transaction', () => {
  assert.match(migration, /recruitos_sync_candidate_registry_payload/i);
  assert.match(migration, /workspace_candidate_registry_projection/i);
  assert.match(migration, /after insert or update on public\.workspace_stores/i);
  assert.match(migration, /candidate_skills/i);
  assert.match(migration, /candidate_employments/i);
  assert.match(migration, /candidate_education/i);
  assert.match(migration, /candidate_events/i);
  assert.match(migration, /security definer[\s\S]*?set search_path = pg_catalog, pg_temp/i);
});

test('migration pins the existing PR #115 candidate pipeline RPC without rewriting its migration', () => {
  assert.match(migration, /alter function public\.recruitos_record_candidate_pipeline\(uuid, jsonb, jsonb, jsonb, jsonb, jsonb\)[\s\S]*?set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /apply the PR #115 tenant workspace and candidate pipeline migrations before/i);
});

test('database guardrails enforce one-way consent and freeze vendor/source after submission', () => {
  assert.match(guardrails, /consent_date is distinct from old\.consent_date/i);
  assert.match(guardrails, /Withdrawn candidate consent cannot be re-enabled/i);
  assert.match(guardrails, /consent cannot be self-asserted as captured/i);
  assert.match(guardrails, /consent_withdrawn_at is null/i);
  assert.match(guardrails, /from public\.submissions/i);
  assert.match(guardrails, /source is distinct from old\.source/i);
  assert.match(guardrails, /candidates_consent_ownership_guard/i);
  assert.match(guardrails, /set search_path = pg_catalog, pg_temp/i);
});

test('preflight and postflight scripts are read-only and expose candidate FK reconciliation state', () => {
  assert.match(preflight, /READ ONLY/i);
  assert.match(preflight, /duplicate_record_code_groups/i);
  assert.match(preflight, /duplicate_email_groups/i);
  assert.match(preflight, /orphan_submission_candidate_references/i);
  assert.match(preflight, /orphan_pipeline_event_candidate_references/i);
  assert.match(postflight, /convalidated/i);
  assert.doesNotMatch(preflight + postflight, /\b(insert|update|delete|alter|drop)\s+(into|table|from|column|constraint)?\b/i);
});
