import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261126170000_recruitos_recruiter_incentive_ledger.sql', import.meta.url), 'utf8');

test('creates tenant-scoped incentive and append-only event tables with placement linkage', () => {
  assert.match(migration, /create table if not exists public\.recruiter_incentives/i);
  assert.match(migration, /primary key \(tenant_id, incentive_id\)/i);
  assert.match(migration, /unique \(tenant_id, reference_number\)/i);
  assert.match(migration, /foreign key \(tenant_id, placement_id\)\s*references public\.placements\(tenant_id, placement_id\)/i);
  assert.match(migration, /create table if not exists public\.recruiter_incentive_events/i);
  assert.match(migration, /foreign key \(tenant_id, incentive_id\)\s*references public\.recruiter_incentives\(tenant_id, incentive_id\)/i);
});

test('enables RLS and revokes direct table access from browser and service roles', () => {
  assert.match(migration, /alter table public\.recruiter_incentives enable row level security/i);
  assert.match(migration, /alter table public\.recruiter_incentive_events enable row level security/i);
  assert.ok(migration.includes("if coalesce(auth.role(),'') <> 'service_role' then"));
});

test('protects immutable incentive terms and append-only event history', () => {
  assert.match(migration, /recruitos_guard_recruiter_incentive_mutation/i);
  assert.match(migration, /recruiter incentive commercial terms and attribution are immutable/i);
  assert.match(migration, /recruiter incentive status transition is invalid/i);
  assert.match(migration, /placements_guard_recruiter_incentive_link/i);
  assert.match(migration, /v_placement_row\.currency is distinct from v_row\.currency/i);
  assert.match(migration, /recruitos_reject_recruiter_incentive_event_mutation/i);
  assert.match(migration, /recruiter incentive events are append-only/i);
});

test('adds a service-role-only overload that composes the placement transaction', () => {
  assert.match(migration, /create or replace function public\.recruitos_record_placement_workflow\([\s\S]*?p_recruiter_incentives jsonb,[\s\S]*?p_recruiter_incentive_events jsonb\)/i);
  assert.match(migration, /security definer set search_path=public,pg_temp/i);
  assert.match(migration, /coalesce\(auth\.role\(\),'\'\)\s*<>\s*'service_role'/i);
  assert.match(migration, /v_result := public\.recruitos_record_placement_workflow\([\s\S]*?p_deleted_placement_ids\s*\)/i);
  assert.match(migration, /recruitos_record_placement_workflow\(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb\)/i);
});

test('validates joined placement ownership, amount cap, snapshot and server-stamped events', () => {
  assert.match(migration, /v_placement_row\.status<>'Joined'/i);
  assert.match(migration, /recruiter incentive must belong to the recruiter of a joined placement/i);
  assert.match(migration, /recruiter incentives exceed the configured per-placement cap/i);
  assert.match(migration, /recruiter incentive projection does not match the workspace snapshot/i);
  assert.match(migration, /recruiter incentive event does not match its server-stamped history/i);
  assert.match(migration, /on conflict\(tenant_id,event_id\) do nothing/i);
});
