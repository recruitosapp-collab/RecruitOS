import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261127073000_recruitos_placement_registry_read_api.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/placement_registry_read_postflight.sql', import.meta.url), 'utf8');

test('placement registry read RPC is tenant scoped, service-role only and search-path pinned', () => {
  assert.match(migration, /create or replace function public\.recruitos_list_placement_registry/);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(migration, /where tenant_id = p_tenant_id/);
  assert.match(migration, /from public\.agencies where id = p_tenant_id for share/);
  assert.match(migration, /from public\.workspace_stores[\s\S]*?tenant_id = p_tenant_id and store_key = 'workspace'[\s\S]*?for share/);
});

test('placement projection requires exact IDs and exact immutable workspace snapshots', () => {
  assert.match(migration, /count\(distinct nullif\(btrim\(value->>'id'\), ''\)\)/);
  assert.match(migration, /p\.snapshot = entry\.value/);
  assert.match(migration, /v_registry_count <> v_expected_count/);
  assert.match(migration, /projection_ready', false/);
});

test('placement query validates filters and uses deterministic indexed ordering', () => {
  for (const value of ['Offer Draft','Offer Extended','Offer Accepted','Joined','Replacement','Cancelled']) assert.ok(migration.includes(value));
  for (const value of ['Not applicable','Reported','Under review','Replacement in progress','Resolved','Declined']) assert.ok(migration.includes(value));
  assert.match(migration, /p_limit > 50/);
  assert.match(migration, /p_offset > 500000/);
  assert.match(migration, /order by coalesce\(p\.joining_date, p\.offer_date\) desc nulls last, p\.updated_at desc, p\.placement_id asc/);
  for (const name of ['placements_tenant_search_gin_idx','placements_tenant_requirement_date_idx','placements_tenant_recruiter_date_idx','placements_tenant_vendor_date_idx']) assert.ok(migration.includes(name));
});

test('placement history and checklist are read from tenant-matched relational children', () => {
  assert.match(migration, /from public\.placement_offer_documents d[\s\S]*?d\.tenant_id = p_tenant_id and d\.placement_id = p\.placement_id/);
  assert.match(migration, /from public\.placement_offer_document_events[\s\S]*?tenant_id = p_tenant_id and placement_id = p\.placement_id/);
  assert.match(migration, /join public\.replacement_guarantees g/);
  assert.match(migration, /from public\.replacement_guarantee_events[\s\S]*?tenant_id = p_tenant_id and placement_id = p\.placement_id/);
  assert.match(migration, /limit 20/);
  assert.match(migration, /placement_offer_documents d where d.tenant_id = p_tenant_id/);
  assert.match(migration, /placement_offer_document_events e where e.tenant_id = p_tenant_id/);
  assert.match(migration, /replacement_guarantee_events e where e.tenant_id = p_tenant_id/);
  assert.match(migration, /jsonb_array_length\(coalesce\(p\.snapshot->'offerChecklist'/);
  assert.match(migration, /d\.is_completed is not distinct from/);
  assert.match(migration, /g\.case_status is distinct from coalesce/);
  assert.match(migration, /p\.currency is distinct from coalesce/);
  assert.match(migration, /concat_ws\(' ', p\.placement_id, p\.record_code, p\.candidate_record_id/);
});

test('placement read RPC grants execution only to service_role and postflight remains read-only', () => {
  assert.match(migration, /revoke all on function public\.recruitos_list_placement_registry[\s\S]*?from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.recruitos_list_placement_registry[\s\S]*?to service_role/);
  assert.match(postflight, /^\s*--[\s\S]*?select/i);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|alter|drop|truncate)\b/i);
});
