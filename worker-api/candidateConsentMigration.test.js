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

test('candidate consent table cannot be accessed directly and RPC is service-role only', () => {
  assert.match(migration, /create or replace function public\.recruitos_record_candidate_consent/i);
  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.doesNotMatch(migration, /set search_path = public/i);
  assert.match(migration, /revoke all on function public\.recruitos_record_candidate_consent\(uuid, jsonb, jsonb, jsonb, jsonb\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_record_candidate_consent\(uuid, jsonb, jsonb, jsonb, jsonb\) to service_role/i);
  assert.match(migration, /revoke all on function public\\.recruitos_reject_candidate_consent_event_mutation\\(\\) from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\\.recruitos_reject_candidate_consent_event_mutation\\(\\) to service_role/i);
});
test('consent RPC compare-and-swaps workspace and appends event plus audit in one transaction', () => {
  assert.match(migration, /from public\.agencies where id = p_tenant_id for update/i);
  assert.match(migration, /from public\.workspace_stores[\s\S]*?store_key = 'workspace'[\s\S]*?for update/i);
  assert.match(migration, /v_current_workspace is distinct from p_expected_workspace/i);
  assert.match(migration, /insert into public\.candidate_consent_events/i);
  assert.match(migration, /values \(p_tenant_id, 'workspace', p_workspace, now\(\)\)/i);
  assert.match(migration, /values \(p_tenant_id, 'audit-events',[\s\S]*?\|\| p_audit_events/i);
});

test('consent RPC verifies the workspace history and audit actor before persisting', () => {
  assert.match(migration, /h\.event->>'actorId' = v_actor_id/i);
  assert.match(migration, /a\.event->>'actorId' = v_actor_id/i);
  assert.match(migration, /candidate consent event does not match the workspace change/i);
  assert.match(migration, /same server-generated event is idempotent/i);
});

test('consent RPC is hardened and serializes idempotency by tenant before checking event replay', () => {
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.doesNotMatch(migration, /set search_path = public/i);
  assert.match(migration, /revoke all on function public\.recruitos_reject_candidate_consent_event_mutation\(\) from public, anon, authenticated, service_role/i);
  assert.ok(migration.indexOf('perform 1 from public.agencies where id = p_tenant_id for update')
    < migration.indexOf('select * into v_existing'), 'tenant row lock must precede idempotency lookup');
});
