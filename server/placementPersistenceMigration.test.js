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
  ]) assert.match(migration, new RegExp('create table if not exists ' + table.replaceAll('.', '\\\\.') + '\\\\s*\\\\('));
  assert.match(migration, /primary key\\s*\\(tenant_id,\\s*placement_id\\)/i);
  assert.match(migration, /foreign key\\s*\\(tenant_id,\\s*placement_id\\)\\s*references public\\.placements\\(tenant_id,placement_id\\)/i);
  assert.match(migration, /unique\\s*\\(tenant_id,\\s*record_code\\)/i);
});

test('enables RLS and revokes direct browser/service-role table access', () => {
  for (const table of ['placements','placement_offer_documents','placement_offer_document_events','replacement_guarantees','replacement_guarantee_events']) {
    assert.match(migration, new RegExp('alter table public\\\\.' + table + ' enable row level security', 'i'));
  }
  assert.match(migration, /revoke all on table public\\.placements,public\\.placement_offer_documents,public\\.placement_offer_document_events,[\\s\\S]*?from public,anon,authenticated,service_role/i);
});

test('protects offer completion and replacement history with database triggers', () => {
  assert.match(migration, /Completed offer documents are immutable/i);
  assert.match(migration, /Offer checklist definitions are locked after extension/i);
  assert.match(migration, /Opened replacement claim terms are immutable/i);
  assert.match(migration, /Closed replacement guarantees are immutable/i);
  assert.match(migration, /Placement with joining or case history cannot be deleted/i);
  assert.match(migration, /Placement lifecycle events are append-only/i);
});

test('uses one service-role-only transaction for workspace and relational projections', () => {
  assert.match(migration, /auth\\.role\\(\\).*service_role/i);
  assert.match(migration, /recruitos_record_recruitment_workflow\\(/i);
  assert.match(migration, /recruitos_record_candidate_pipeline\\(/i);
  assert.match(migration, /v_current_workspace is distinct from p_expected_workspace/i);
  assert.match(migration, /workspace_stores[\\s\\S]*?store_key='workspace'/i);
  assert.match(migration, /workspace_stores[\\s\\S]*?store_key='audit-events'/i);
  assert.match(migration, /p\\.value=v_placement\\.snapshot/i);
  assert.match(migration, /placement_offer_document_events/i);
  assert.match(migration, /replacement_guarantee_events/i);
  assert.match(migration, /grant execute on function public\\.recruitos_record_placement_workflow[\\s\\S]*?to service_role/i);
});

test('makes event replay idempotent but rejects event ID reuse with different metadata', () => {
  assert.match(migration, /on conflict\\(tenant_id,event_id\\) do nothing/i);
  assert.match(migration, /placement_event_conflict/i);
  assert.match(migration, /v_existing_offer_event\\.actor_name is distinct from v_offer_event\\.actor_name/i);
  assert.match(migration, /v_existing_guarantee_event\\.resolution_notes is distinct from v_guarantee_event\\.resolution_notes/i);
});

test('maps unique and foreign-key conflicts to safe conflict results', () => {
  assert.match(migration, /when unique_violation then return jsonb_build_object\\('saved',false,'reason','placement_conflict'\\)/i);
  assert.match(migration, /when foreign_key_violation then return jsonb_build_object\\('saved',false,'reason','placement_link_conflict'\\)/i);
  assert.match(migration, /Placement deletion conflicts with linked lifecycle history/i);
});
