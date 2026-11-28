import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261128200000_recruitos_partner_workspace_registry_read.sql', import.meta.url);
const postflightUrl = new URL('../supabase/verification/partner_workspace_registry_read_postflight.sql', import.meta.url);
const rollbackUrl = new URL('../supabase/verification/partner_workspace_registry_read_rollback.sql', import.meta.url);

test('partner workspace read RPC is tenant-scoped, bounded and service-role only', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  assert.match(sql, /create or replace function public\.recruitos_list_partner_workspace_registry\(/i);
  assert.match(sql, /security definer/i);
  assert.match(sql, /set search_path = pg_catalog, pg_temp/i);
  assert.match(sql, /auth\.role\(\).*service_role/is);
  assert.match(sql, /where tenant_id = p_tenant_id and store_key = 'workspace'/i);
  assert.match(sql, /p_limit < 1 or p_limit > 50/i);
  assert.match(sql, /p_offset < 0 or p_offset > 500000/i);
  assert.match(sql, /for share/i);
  assert.match(sql, /revoke all on function public\.recruitos_list_partner_workspace_registry/i);
  assert.match(sql, /grant execute on function public\.recruitos_list_partner_workspace_registry[\s\S]*to service_role/i);
});

test('partner read projection never returns contact, tax, address or internal note fields', async () => {
  const sql = await readFile(migrationUrl, 'utf8');
  for (const field of ['recruiterCode', 'vendorCode', 'companyName', 'specialties', 'commissionPercent']) {
    assert.ok(sql.includes("'" + field + "'"), 'missing safe projection field ' + field);
  }
  for (const field of ['name', 'email', 'phone', 'mobile', 'gstin', 'billingAddress', 'address', 'notes', 'contactName', 'contactEmail']) {
    assert.equal(sql.includes("'" + field + "'"), false, 'unexpected PII projection field ' + field);
  }
  assert.match(sql, /to_tsvector[\s\S]*recruiterCode/);
  assert.match(sql, /companyName/);
  assert.match(sql, /GIN is a coarse tenant-local prefilter/i);
  assert.equal((sql.match(/'\[\"string\", \"numeric\"\]'::jsonb/g) || []).length, 2, 'numeric target/commission values must remain searchable');
  assert.match(sql, /not a normalized profile projection/i);
});

test('read-only postflight checks privileges, pinned search path and tenant-local index', async () => {
  const sql = await readFile(postflightUrl, 'utf8');
  assert.match(sql, /to_regprocedure\([\s\S]*public\.recruitos_list_partner_workspace_registry/i);
  assert.match(sql, /security_definer/i);
  assert.match(sql, /anon_can_execute/i);
  assert.match(sql, /authenticated_can_execute/i);
  assert.match(sql, /service_role_can_execute/i);
  assert.match(sql, /workspace_stores_partner_search_gin_idx/i);
});


test('disposable rollback removes only the partner read function and its dedicated index', async () => {
  const sql = await readFile(rollbackUrl, 'utf8');
  assert.match(sql, /begin;[\s\S]*commit;/i);
  assert.match(sql, /drop function if exists public\.recruitos_list_partner_workspace_registry/i);
  assert.match(sql, /drop index if exists public\.workspace_stores_partner_search_gin_idx/i);
  assert.match(sql, /never run against production\/shared Supabase/i);
});
