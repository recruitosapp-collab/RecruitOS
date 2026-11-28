import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const sql = await readFile(new URL('supabase/migrations/20261129050000_recruitos_placement_registry_detail_read.sql', root), 'utf8');

test('placement detail RPC is service-role-only, tenant-bound and calls the full reconciliation reader', () => {
  assert.match(sql, /recruitos_get_placement_registry_record/);
  assert.match(sql, /auth\.role\(\).*service_role/s);
  assert.match(sql, /set search_path = pg_catalog, pg_temp/i);
  assert.match(sql, /from public\.agencies where id = p_tenant_id for share/i);
  assert.match(sql, /from public\.workspace_stores[\s\S]*tenant_id = p_tenant_id[\s\S]*store_key = 'workspace'[\s\S]*for share/i);
  assert.match(sql, /recruitos_list_placement_registry/);
  assert.match(sql, /to_regprocedure\('public\.recruitos_list_placement_registry\(uuid,text,text,text,text,text,text,text,text,date,date,integer,integer\)'\)/);
  assert.match(sql, /p_include_candidate_pii/);
  assert.match(sql, /candidate_name/);
  assert.match(sql, /grant execute[\s\S]*to service_role/i);
});

test('placement detail RPC returns only an explicit empty incomplete marker or a strict allowlisted record', () => {
  assert.match(sql, /'projection_ready', false, 'record', null/);
  assert.match(sql, /'projection_ready', true, 'record', v_record/);
  assert.match(sql, /raise exception 'Placement detail reconciliation RPC returned an invalid page'/);
  assert.match(sql, /offer_checklist_history/);
  assert.match(sql, /replacement_case_history/);
  assert.doesNotMatch(sql, /'snapshot'\s*,/i);
});
