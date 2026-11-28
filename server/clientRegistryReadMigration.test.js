import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261128180000_recruitos_client_registry_read_api.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/client_registry_read_postflight.sql', import.meta.url), 'utf8');

test('client read RPC is service-role-only with a pinned search path and tenant lock', () => {
  assert.match(migration, /create or replace function public\.recruitos_list_client_registry/);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/);
  assert.match(migration, /from public\.agencies where id = p_tenant_id for share/);
  assert.match(migration, /from public\.workspace_stores[\s\S]*?tenant_id = p_tenant_id and store_key = 'workspace'[\s\S]*?for share/);
});

test('client read RPC requires exact tenant ID and source-snapshot reconciliation', () => {
  assert.match(migration, /count\(distinct nullif\(trim\(item\.value ->> 'id'\), ''\)\)/);
  assert.match(migration, /v_registry_count <> v_expected_count/);
  assert.match(migration, /c\.source_snapshot = item\.value/);
  assert.match(migration, /c\.tenant_id = p_tenant_id/);
  assert.match(migration, /projection_ready', false/);
});

test('client read filters and search exclude private contact and billing fields', () => {
  assert.match(migration, /p_lead_stage/);
  assert.match(migration, /p_owner_id/);
  assert.match(migration, /p_follow_up_from/);
  assert.match(migration, /clients_tenant_search_gin_idx/);
  const outputStart = migration.lastIndexOf('jsonb_build_object(');
  const outputEnd = migration.indexOf(') as row_data', outputStart);
  assert.ok(outputStart >= 0 && outputEnd > outputStart);
  const output = migration.slice(outputStart, outputEnd);
  for (const field of ['primary_contact_email', 'primary_contact_phone', 'gstin', 'billing_address', 'notes']) {
    assert.equal(output.includes(field), false, field);
  }
});

test('client read RPC validates bounded filters and stable pagination', () => {
  assert.match(migration, /p_limit < 1 or p_limit > 50/);
  assert.match(migration, /p_offset < 0 or p_offset > 500000/);
  assert.match(migration, /char_length\(v_query\) > 120/);
  assert.match(migration, /order by c\.updated_at desc nulls last, c\.client_id asc/);
  assert.match(migration, /limit p_limit offset p_offset/);
});

test('client read function grants execution only to service_role', () => {
  assert.match(migration, /revoke all on function public\.recruitos_list_client_registry[\s\S]*?from public, anon, authenticated, service_role/);
  assert.match(migration, /grant execute on function public\.recruitos_list_client_registry[\s\S]*?to service_role/);
});

test('postflight is read-only and verifies RLS, function configuration and grants', () => {
  assert.match(postflight, /^\s*--[\s\S]*?select/i);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|alter|create|drop|truncate|grant|revoke)\b/i);
  assert.match(postflight, /clients_rls_enabled/);
  assert.match(postflight, /search_path=pg_catalog, pg_temp/);
  assert.match(postflight, /service_role_can_execute_rpc/);
});
