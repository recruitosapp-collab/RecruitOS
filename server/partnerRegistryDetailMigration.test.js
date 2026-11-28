import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migration = await readFile(new URL('../supabase/migrations/20261128201000_recruitos_partner_registry_detail_read.sql', import.meta.url), 'utf8');
const postflight = await readFile(new URL('../supabase/verification/partner_registry_detail_read_postflight.sql', import.meta.url), 'utf8');
const rollback = await readFile(new URL('../supabase/verification/partner_registry_detail_read_rollback.sql', import.meta.url), 'utf8');
const openapi = await readFile(new URL('../docs/openapi/recruitos-v1.yaml', import.meta.url), 'utf8');

test('partner detail RPC is tenant-bound, service-role-only and read-only', () => {
  assert.match(migration, /recruitos_get_partner_workspace_record\s*\(\s*p_tenant_id uuid,\s*p_view text,\s*p_record_id text/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/i);
  assert.match(migration, /where id = p_tenant_id for share/i);
  assert.match(migration, /where tenant_id = p_tenant_id and store_key = 'workspace'\s+for share/i);
  assert.match(migration, /p_view not in \('recruiters', 'vendors'\)/i);
  assert.match(migration, /p_record_id <> btrim\(p_record_id\)/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /revoke all on function public\.recruitos_get_partner_workspace_record[\s\S]*from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function public\.recruitos_get_partner_workspace_record[\s\S]*to service_role/i);
  assert.doesNotMatch(migration, /\b(insert|update|delete)\s+into\s+public\./i);
});

test('detail RPC requires a complete unique source register before returning one record', () => {
  assert.match(migration, /count\(\*\), count\(distinct nullif\(btrim\(value->>'id'\), ''\)\)/i);
  assert.match(migration, /v_expected_count <> v_distinct_count/i);
  assert.match(migration, /v_code_count <> v_code_rows/i);
  assert.match(migration, /projection_ready', false, 'rows', '\[\]'::jsonb, 'total', 0/i);
  assert.match(migration, /where value->>'id' = p_record_id/i);
  assert.match(migration, /projection_ready', true, 'rows', jsonb_build_array\(v_projected\), 'total', 1/i);
});

test('detail projection contains only approved recruiter and vendor fields', () => {
  for (const field of ['recruiterCode', 'specialties', 'target', 'vendorCode', 'companyName', 'commissionPercent', 'createdAt', 'updatedAt']) {
    assert.ok(migration.includes("'" + field + "'"), field);
  }
  for (const privateField of ["->>'name'", "->>'email'", "->>'phone'", "->>'gstin'", "->>'billingAddress'", "->>'notes'", "->>'contact'"]) {
    assert.equal(migration.includes(privateField), false, privateField);
  }
});

test('postflight is read-only and verifies ACL/search_path while rollback removes only the new RPC', () => {
  assert.match(postflight, /select[\s\S]*pg_catalog\.pg_proc/i);
  assert.match(postflight, /has_function_privilege\('anon'/i);
  assert.match(postflight, /has_function_privilege\('authenticated'/i);
  assert.match(postflight, /has_function_privilege\('service_role'/i);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|alter|drop)\s+/i);
  assert.match(rollback, /DISPOSABLE STAGING ONLY/i);
  assert.match(rollback, /drop function if exists public\.recruitos_get_partner_workspace_record\(uuid, text, text\)/i);
  assert.doesNotMatch(rollback, /\b(insert|update|delete)\s+into\s+public\./i);
});


test('OpenAPI documents the bounded partner detail operations', () => {
  assert.match(openapi, /operationId: getRecruiter[\s\S]*bounded tenant-scoped detail RPC/i);
  assert.match(openapi, /operationId: getVendor[\s\S]*bounded tenant-scoped detail RPC/i);
  assert.match(openapi, /\/api\/v1\/recruiters\/\{id\}/);
  assert.match(openapi, /\/api\/v1\/vendors\/\{id\}/);
});
test('detail RPC rejects malformed IDs, specialties and partner field types before projection', () => {
  assert.match(migration, /jsonb_typeof\(value->'id'\) is distinct from 'string'/i);
  assert.match(migration, /value->>'id' <> btrim\(value->>'id'\)/i);
  assert.match(migration, /jsonb_array_length\(value->'specialties'\) > 40/i);
  assert.match(migration, /jsonb_typeof\(value->'commissionPercent'\) not in \('number', 'string', 'null'\)/i);
  assert.match(migration, /char_length\(value->>'commissionPercent'\) > 18/i);
});
