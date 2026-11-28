import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261128210000_recruitos_client_registry_detail_read.sql', import.meta.url), 'utf8');
const postflight = await readFile(new URL('../supabase/verification/client_registry_detail_read_postflight.sql', import.meta.url), 'utf8');
const rollback = await readFile(new URL('../supabase/verification/client_registry_detail_read_rollback.sql', import.meta.url), 'utf8');
const openapi = await readFile(new URL('../docs/openapi/recruitos-v1.yaml', import.meta.url), 'utf8');

test('client detail RPC is tenant-bound, service-role-only and read-only', () => {
  assert.match(migration, /recruitos_get_client_registry_record\s*\(\s*p_tenant_id uuid,\s*p_record_id text/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/i);
  assert.match(migration, /where id = p_tenant_id for share/i);
  assert.match(migration, /where tenant_id = p_tenant_id and store_key = 'workspace'\s+for share/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /char_length\(trim\(p_record_id\)\) not between 1 and 120/i);
  assert.match(migration, /revoke all on function public\.recruitos_get_client_registry_record[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function public\.recruitos_get_client_registry_record[\s\S]*to service_role/i);
  assert.doesNotMatch(migration, /\b(insert|update|delete)\s+into\s+public\./i);
});

test('client detail RPC reconciles the complete source and normalized client register', () => {
  assert.match(migration, /count\(\*\), count\(distinct nullif\(trim\(item\.value ->> 'id'\), ''\)\)/i);
  assert.match(migration, /c\.source_snapshot = item\.value/i);
  assert.match(migration, /c\.primary_contact_email is not distinct from coalesce\(item\.value ->> 'email', ''\)/i);
  assert.match(migration, /c\.gstin is not distinct from coalesce\(item\.value ->> 'gstin', ''\)/i);
  assert.match(migration, /c\.billing_address is not distinct from coalesce\(item\.value ->> 'billingAddress', ''\)/i);
  const projection = migration.match(/coalesce\(jsonb_agg\(jsonb_build_object\([\s\S]*?\) order by c\.client_id/i)?.[0] || '';
  assert.ok(projection.length > 0);
  assert.doesNotMatch(projection, /email|phone|gstin|billing|contact|notes/i);
});

test('postflight is read-only and rollback removes only the detail function', () => {
  assert.match(postflight, /to_regprocedure\('public\.recruitos_get_client_registry_record\(uuid,text\)'\)/i);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|drop|alter)\b/i);
  assert.match(rollback, /drop function if exists public\.recruitos_get_client_registry_record\(uuid, text\)/i);
  assert.doesNotMatch(rollback, /drop table|truncate|delete from/i);
  assert.match(openapi, /Returns one company-only client projection through a bounded tenant-scoped detail RPC/i);
});
