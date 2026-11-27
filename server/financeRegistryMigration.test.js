import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration = readFileSync(new URL('../supabase/migrations/20261127200000_recruitos_finance_workspace_registry_read.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/finance_workspace_registry_read_postflight.sql', import.meta.url), 'utf8');
const signature = 'recruitos_list_finance_workspace_registry(uuid,text,text,text,text,text,text,text,text,text,date,date,date,date,integer,integer)';

test('finance registry migration creates one tenant-scoped workspace search index', () => {
  assert.match(migration, /create index if not exists workspace_stores_finance_search_gin_idx/i);
  assert.match(migration, /using gin/i);
  assert.match(migration, /jsonb_to_tsvector/i);
  assert.match(migration, /where store_key = 'workspace'/i);
});

test('finance registry RPC is service-role-only with a fixed search path', () => {
  assert.match(migration, /create or replace function public\.recruitos_list_finance_workspace_registry/i);
  assert.match(migration, /security definer\s+set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/i);
  assert.ok(migration.includes('revoke all on function public.' + signature + ' from public, anon, authenticated'));
  assert.ok(migration.includes('grant execute on function public.' + signature + ' to service_role'));
});

test('finance registry RPC locks and scopes the tenant and workspace store', () => {
  assert.match(migration, /perform 1 from public\.agencies where id = p_tenant_id for share/i);
  assert.match(migration, /where tenant_id = p_tenant_id and store_key = 'workspace'\s+for share/i);
  assert.match(migration, /jsonb_typeof\(v_records\) is distinct from 'array'/i);
});

test('finance registry RPC bounds filters and uses stable pagination', () => {
  assert.match(migration, /p_limit < 1 or p_limit > 50/i);
  assert.match(migration, /p_offset < 0 or p_offset > 500000/i);
  assert.match(migration, /char_length\(btrim\(p_query\)\), 0\) > 120/i);
  assert.match(migration, /value->>'id' asc/i);
  assert.match(migration, /lower\(btrim\(value->>'followUpOwner'\)\) = lower\(btrim\(p_owner\)\)/i);
  assert.match(migration, /limit p_limit offset p_offset/i);
});

test('finance registry RPC verifies record identities and invoice-number uniqueness', () => {
  assert.match(migration, /count\(distinct nullif\(btrim\(value->>'id'\), ''\)\)/i);
  assert.match(migration, /count\(distinct lower\(btrim\(value->>'invoice'\)\)\)/i);
  assert.match(migration, /projection_ready', false/i);
});

test('postflight checks index, function search path and execute grants without mutations', () => {
  assert.match(postflight, /workspace_stores_finance_search_gin_idx/i);
  assert.match(postflight, /search_path=pg_catalog, pg_temp/i);
  assert.match(postflight, /has_function_privilege\('service_role'/i);
  assert.doesNotMatch(postflight, /^\s*(insert|update|delete|truncate|drop|alter|create)\b/im);
});

test('migration contains no data mutation or destructive DDL', () => {
  assert.doesNotMatch(migration, /^\s*(insert|update|delete|truncate|drop|alter)\b/im);
});
