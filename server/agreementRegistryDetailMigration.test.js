import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const sql = await readFile(new URL('supabase/migrations/20261129070000_recruitos_agreement_registry_detail_read.sql', root), 'utf8');

test('agreement detail RPC is service-role-only and locked to the configured tenant', () => {
  assert.match(sql, /recruitos_get_agreement_registry_record/);
  assert.match(sql, /auth\.role\(\).*service_role/s);
  assert.match(sql, /set search_path = pg_catalog, pg_temp/i);
  assert.match(sql, /from public\.agencies where id = p_tenant_id for share/i);
  assert.match(sql, /from public\.workspace_stores[\s\S]*tenant_id = p_tenant_id[\s\S]*store_key = 'workspace'[\s\S]*for share/i);
  assert.match(sql, /grant execute[\s\S]*to service_role/i);
});

test('agreement detail reconciles source, normalized columns, versions and approval events', () => {
  assert.match(sql, /source_snapshot is distinct from v_source/i);
  assert.match(sql, /agreement_versions/);
  assert.match(sql, /terms_snapshot is not distinct from item\.value->'terms'/i);
  assert.match(sql, /agreement_events/);
  assert.match(sql, /event_snapshot is not distinct from item\.value/i);
  assert.match(sql, /v_relational_count <> v_legacy_count/i);
  assert.match(sql, /'projection_ready', false, 'record', null/i);
});

test('agreement detail never projects source, private document, client tax/address or actor columns', () => {
  const recordProjection = sql.slice(sql.indexOf('v_record := jsonb_build_object'));
  assert.doesNotMatch(recordProjection, /client_address_snapshot|client_gstin_snapshot|document_asset_id|source_snapshot|approved_by|created_by|updated_by|actor_id/i);
  assert.match(recordProjection, /'versions', v_versions_out/);
  assert.match(recordProjection, /'history', v_history_out/);
});
