import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261128062000_recruitos_candidate_consent_atomic.sql', import.meta.url), 'utf8');

test('candidate consent ledger is tenant-bound and append-only', () => {
  assert.match(migration, /create table if not exists public\.candidate_consent_events/i);
  assert.match(migration, /tenant_id uuid not null references public\.agencies\(id\) on delete restrict/i);
  assert.match(migration, /primary key \(tenant_id, event_id\)/i);
  assert.match(migration, /alter table public\.candidate_consent_events enable row level security/i);
  assert.match(migration, /revoke all on table public\.candidate_consent_events from public, anon, authenticated, service_role/i);
  assert.match(migration, /before update or delete on public\.candidate_consent_events/i);
  assert.match(migration, /Candidate consent events are append-only/i);
});

test('consent RPC is service-role only and all nested definer workflows have pinned search paths', () => {
  assert.match(migration, /create or replace function public\.recruitos_record_candidate_consent/i);
  assert.match(migration, /p_recruitment jsonb/i);
  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.doesNotMatch(migration, /set search_path = public/i);
  assert.match(migration, /revoke all on function public\.recruitos_record_candidate_consent\(uuid, jsonb, jsonb, jsonb, jsonb, jsonb\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_record_candidate_consent\(uuid, jsonb, jsonb, jsonb, jsonb, jsonb\) to service_role/i);
  assert.match(migration, /alter function public\.recruitos_record_candidate_pipeline\([\s\S]*?set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /alter function public\.recruitos_record_candidate_workflow\([\s\S]*?set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /alter function public\.recruitos_record_recruitment_workflow\([\s\S]*?set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /revoke all on function public\.recruitos_reject_candidate_consent_event_mutation\(\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_reject_candidate_consent_event_mutation\(\) to service_role/i);
});

test('consent RPC preflights and atomically composes candidate, pipeline and interview workflows', () => {
  assert.match(migration, /to_regprocedure\('public\.recruitos_record_candidate_workflow/i);
  assert.match(migration, /to_regprocedure\('public\.recruitos_record_candidate_pipeline/i);
  assert.match(migration, /to_regprocedure\('public\.recruitos_record_recruitment_workflow/i);
  assert.match(migration, /v_candidate_result := public\.recruitos_record_candidate_workflow/i);
  assert.match(migration, /v_interview_result := public\.recruitos_record_recruitment_workflow/i);
  assert.match(migration, /p_recruitment -> 'candidate_events'/i);
  assert.match(migration, /p_recruitment -> 'pipeline_events'/i);
  assert.match(migration, /p_recruitment -> 'interview_events'/i);
  assert.match(migration, /raise exception using errcode = '40001'/i);
  assert.ok(migration.indexOf('insert into public.candidate_consent_events')
    > migration.indexOf('v_candidate_result := public.recruitos_record_candidate_workflow'),
    'consent event must be inserted only after the candidate workflow succeeds');
});

test('consent RPC verifies server-stamped workspace history and consent audit event', () => {
  assert.match(migration, /v_history_event ->> 'actorId' <> v_actor_id/i);
  assert.match(migration, /v_history_event ->> 'action' <> v_action/i);
  assert.match(migration, /v_audit_event is null/i);
  assert.match(migration, /consent_captured/i);
  assert.match(migration, /consent_withdrawn/i);
  assert.match(migration, /same server-generated event is idempotent/i);
  assert.match(migration, /\(v_history_event ->> 'at'\)::timestamptz is distinct from v_occurred_at/i);
});

test('tenant lock precedes idempotency lookup and duplicate events are compared exactly', () => {
  assert.ok(migration.indexOf('perform 1 from public.agencies where id = p_tenant_id for update')
    < migration.indexOf('select * into v_existing'), 'tenant row lock must precede idempotency lookup');
  assert.match(migration, /v_existing\.candidate_record_id = v_candidate_id/i);
  assert.match(migration, /v_existing\.actor_id = v_actor_id/i);
  assert.match(migration, /v_existing\.occurred_at = v_occurred_at/i);
  assert.match(migration, /return jsonb_build_object\('saved', true, 'duplicate', true/i);
});
