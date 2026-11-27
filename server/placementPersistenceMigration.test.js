import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261126160000_recruitos_placement_lifecycle_atomic.sql', import.meta.url), 'utf8');

test('creates tenant-scoped placement, offer-document and replacement guarantee tables', () => {
  for (const table of [
    'public.placements',
    'public.placement_offer_documents',
    'public.placement_offer_document_events',
    'public.replacement_guarantees',
    'public.replacement_guarantee_events',
  ]) assert.ok(migration.includes('create table if not exists ' + table + ' ('));
  assert.ok(migration.includes('primary key (tenant_id, placement_id)'));
  assert.ok(migration.includes('foreign key (tenant_id,placement_id) references public.placements(tenant_id,placement_id)'));
  assert.ok(migration.includes('unique (tenant_id, record_code)'));
});

test('enables RLS and revokes direct browser/service-role table access', () => {
  for (const table of ['placements','placement_offer_documents','placement_offer_document_events','replacement_guarantees','replacement_guarantee_events']) {
    assert.ok(migration.includes('alter table public.' + table + ' enable row level security'));
  }
  assert.ok(migration.includes('from public,anon,authenticated,service_role'));
});

test('protects offer completion and replacement history with database triggers', () => {
  for (const phrase of [
    'Completed offer documents are immutable',
    'Offer checklist definitions are locked after extension',
    'Opened replacement claim terms are immutable',
    'Closed replacement guarantees are immutable',
    'Placement with joining or case history cannot be deleted',
    'Placement lifecycle events are append-only',
    'Invalid offer and placement status transition',
  ]) assert.ok(migration.includes(phrase));
});

test('uses one service-role-only transaction for workspace and relational projections', () => {
  for (const phrase of [
    "coalesce(auth.role(),'')<>'service_role'",
    'recruitos_record_recruitment_workflow(',
    'recruitos_record_candidate_pipeline(',
    'v_current_workspace is distinct from p_expected_workspace',
    "store_key='workspace'",
    "store_key='audit-events'",
    'p.value=v_placement.snapshot',
    'grant execute on function public.recruitos_record_placement_workflow',
    'to service_role',
  ]) assert.ok(migration.includes(phrase));
});

test('makes event replay idempotent but rejects event ID reuse with different metadata', () => {
  for (const phrase of [
    'on conflict(tenant_id,event_id) do nothing',
    'placement_conflict',
    'v_existing_offer_event.actor_name is distinct from v_offer_event.actor_name',
    'v_existing_guarantee_event.resolution_notes is distinct from v_guarantee_event.resolution_notes',
  ]) assert.ok(migration.includes(phrase));
});

test('maps unique and foreign-key conflicts to safe conflict results', () => {
  assert.ok(migration.includes("when unique_violation then return jsonb_build_object('saved',false,'reason','placement_conflict')"));
  assert.ok(migration.includes("when foreign_key_violation then return jsonb_build_object('saved',false,'reason','placement_link_conflict')"));
  assert.ok(migration.includes('Placement deletion conflicts with linked lifecycle history'));
});


test('pins all placement lifecycle functions to trusted search paths', () => {
  assert.equal((migration.match(/set search_path=pg_catalog,pg_temp/gi) || []).length, 5);
  assert.doesNotMatch(migration, /search_path\\s*=\\s*public\\s*,\\s*pg_temp/i);
  assert.match(migration, /security definer set search_path=pg_catalog,pg_temp as \\$\\$/i);
  assert.match(migration, /revoke all on function public\\.recruitos_record_placement_workflow/i);
});
