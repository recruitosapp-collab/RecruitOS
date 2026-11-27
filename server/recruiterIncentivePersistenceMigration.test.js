import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261126170000_recruitos_recruiter_incentive_ledger.sql', import.meta.url), 'utf8');
const placementMigration = await readFile(new URL('../supabase/migrations/20261126160000_recruitos_placement_lifecycle_atomic.sql', import.meta.url), 'utf8');
const securityPostflight = await readFile(new URL('../supabase/verification/placement_incentive_security_postflight.sql', import.meta.url), 'utf8');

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
  assert.match(migration, /security definer set search_path=pg_catalog,pg_temp/i);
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


test('uses valid dollar-quoted bodies and trusted search paths for every incentive function', () => {
  assert.doesNotMatch(migration, /\\bas\\s+\\$(?:\\s|$)/i);
  assert.doesNotMatch(migration, /\\n[ \\t]*\\$(?!\\$);[ \\t]*\\n/m);
  assert.equal((migration.match(/\\$\\$/g) || []).length % 2, 0);
  assert.equal((migration.match(/set search_path=pg_catalog,pg_temp/gi) || []).length, 4);
  assert.doesNotMatch(migration, /search_path\\s*=\\s*public\\s*,\\s*pg_temp/i);
  assert.equal((placementMigration.match(/set search_path=pg_catalog,pg_temp/gi) || []).length, 5);
  assert.doesNotMatch(placementMigration, /search_path\\s*=\\s*public\\s*,\\s*pg_temp/i);
  for (const fn of [
    'recruitos_guard_recruiter_incentive_mutation',
    'recruitos_reject_recruiter_incentive_event_mutation',
    'recruitos_guard_placement_recruiter_incentive_link',
  ]) {
    assert.match(migration, new RegExp('revoke all on function public\\\\.' + fn + '\\\\(\\\\) from public, anon, authenticated, service_role', 'i'));
  }
});

test('postflight checks all seven trigger functions and both service-role-only RPC overloads', () => {
  const signatures = [
    'public.recruitos_guard_placement_mutation()',
    'public.recruitos_guard_offer_document_mutation()',
    'public.recruitos_guard_replacement_guarantee_mutation()',
    'public.recruitos_reject_placement_event_mutation()',
    'public.recruitos_guard_recruiter_incentive_mutation()',
    'public.recruitos_reject_recruiter_incentive_event_mutation()',
    'public.recruitos_guard_placement_recruiter_incentive_link()',
    'public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)',
    'public.recruitos_record_placement_workflow(uuid,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb,jsonb)',
  ];
  for (const signature of signatures) assert.ok(securityPostflight.includes(signature));
  assert.match(securityPostflight, /search_path=pg_catalog, pg_temp/i);
  assert.match(securityPostflight, /has_function_privilege\\('service_role'/i);
  assert.match(securityPostflight, /has_function_privilege\\('anon'/i);
  assert.match(securityPostflight, /has_function_privilege\\('authenticated'/i);
  assert.match(securityPostflight, /execute_boundary_matches/i);
});
