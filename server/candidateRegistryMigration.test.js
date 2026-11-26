import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127053000_recruitos_candidate_registry.sql', import.meta.url), 'utf8');

test('candidate registry migration creates tenant-scoped profile and child ledgers', () => {
  for (const table of ['candidates','candidate_skills','candidate_employments','candidate_education','candidate_events']) {
    assert.match(migration, new RegExp('create table if not exists public\\.' + table + '\\b', 'i'));
    assert.match(migration, new RegExp('alter table public\\.' + table + ' enable row level security', 'i'));
    assert.match(migration, new RegExp('revoke all on table public\\.' + table + ' from public, anon, authenticated, service_role', 'i'));
  }
});

test('candidate identity and consent guards are enforced in PostgreSQL', () => {
  assert.match(migration, /v_registry_attribution_version/i);
  assert.match(migration, /recruitos_guard_candidate_row/i);
  assert.match(migration, /Candidate identity, record code and creator attribution are immutable/i);
  assert.match(migration, /A captured candidate consent date cannot be rewritten/i);
  assert.match(migration, /Candidate profiles cannot be deleted/i);
});

test('candidate event history is append-only and contains field metadata rather than profile values', () => {
  assert.match(migration, /candidate_events_append_only/i);
  assert.match(migration, /Candidate event history is append-only/i);
  assert.match(migration, /jsonb_build_object\('candidateId'.*'changedFields'/is);
});

test('candidate RPC composes requirement persistence and requires server audit attribution', () => {
  assert.match(migration, /recruitos_record_requirement_registry\(/i);
  assert.match(migration, /p_audit_events jsonb/i);
  assert.match(migration, /v_event ->> 'actorId' is distinct from trim\(p_actor_id\)/i);
  assert.match(migration, /grant execute on function public\\.recruitos_record_candidate_registry\\(uuid,jsonb,jsonb,jsonb,text\\) to service_role/i);
});
