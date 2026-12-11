import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261126140000_recruitos_candidate_pipeline_atomic.sql', import.meta.url), 'utf8');

test('candidate pipeline tables are tenant scoped and parent-linked', () => {
  assert.match(migration, /primary key \(tenant_id, submission_id\)/i);
  assert.match(migration, /foreign key \(tenant_id, submission_id\)/i);
  assert.match(migration, /references public\.agencies\(id\)/i);
  assert.match(migration, /candidate_record_id text not null/i);
  assert.match(migration, /submissions_new_candidate_requirement_unique/i);
  assert.match(migration, /where server_created = true/i);
  assert.match(migration, /requirement_record_id text not null/i);
});

test('pipeline events are append-only and direct table access is revoked', () => {
  assert.match(migration, /pipeline_events_append_only/i);
  assert.match(migration, /before update or delete on public\.pipeline_events/i);
  assert.match(migration, /revoke all on table public\.submissions from public, anon, authenticated, service_role/i);
  assert.match(migration, /revoke all on table public\.pipeline_events from public, anon, authenticated, service_role/i);
});

test('submission attribution is immutable and normalized stage is constrained', () => {
  assert.match(migration, /recruitos_guard_submission_mutation/i);
  assert.match(migration, /submission ownership and attribution are immutable/i);
  assert.match(migration, /stage in \('Submitted', 'Screening', 'Shortlisted', 'Interview', 'Offer'/i);
});

test('atomic RPC is service-role only and compare-and-swap protected', () => {
  assert.match(migration, /recruitos_record_candidate_pipeline/i);
  assert.match(migration, /security definer/i);
  assert.match(migration, /auth\.role\(\).*service_role/is);
  assert.match(migration, /v_current_workspace is distinct from p_expected_workspace/i);
  assert.match(migration, /workspace_stores/i);
  assert.match(migration, /coalesce\(v_current_audit, '\[\]'::jsonb\) \|\| p_audit_events/i);
});

test('RPC verifies event provenance and supports exact idempotent replay', () => {
  assert.match(migration, /stageHistory/i);
  assert.match(migration, /pipeline event does not match the candidate workspace snapshot/i);
  assert.match(migration, /v_current_workspace is not distinct from p_workspace/i);
  assert.match(migration, /duplicate', true/i);
});
