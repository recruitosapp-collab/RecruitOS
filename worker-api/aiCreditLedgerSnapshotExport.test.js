import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261126233500_recruitos_ai_credit_ledger_snapshot_export.sql', import.meta.url);
const postflightUrl = new URL('../supabase/verification/ai_credit_ledger_append_only_postflight.sql', import.meta.url);
const [migration, postflight] = await Promise.all([
  readFile(migrationUrl, 'utf8'),
  readFile(postflightUrl, 'utf8'),
]);

test('every ledger insert serializes with the same tenant advisory lock as normal writers', () => {
  assert.match(migration, /create or replace function public\.recruitos_ai_credit_ledger_serialize_insert\(\)/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /pg_advisory_xact_lock\([\s\S]*hashtext\('ai-credit-ledger:' \|\| new\.tenant_id::text\)/i);
  assert.match(migration, /before insert on public\.ai_credit_ledger/i);
});

test('snapshot export holds the writer lock before counting and returns ordered bounded entries', () => {
  assert.match(migration, /recruitos_export_ai_credit_ledger\(\s*p_tenant_id uuid,\s*p_limit integer default 10000/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /pg_advisory_xact_lock\([\s\S]*ai-credit-ledger:/i);
  assert.match(migration, /select count\(\*\)[\s\S]*from public\.ai_credit_ledger/i);
  assert.match(migration, /v_total > p_limit/i);
  assert.match(migration, /jsonb_agg\([\s\S]*order by entry\.created_at asc, entry\.id asc/i);
  assert.doesNotMatch(migration, /security definer/i);
});

test('snapshot export is executable only by the service role', () => {
  assert.match(migration, /revoke all on function public\.recruitos_export_ai_credit_ledger\(uuid, integer\)\s+from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_export_ai_credit_ledger\(uuid, integer\)\s+to service_role/i);
});

test('read-only postflight verifies insert serialization and snapshot RPC grants', () => {
  assert.doesNotMatch(postflight, /^\s*(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/gim);
  assert.match(postflight, /append_only_insert_serialization_trigger_enabled/);
  assert.match(postflight, /snapshot_export_rpc_service_role_execute/);
  assert.match(postflight, /snapshot_export_rpc_browser_roles_denied/);
});

test('read-only postflight verifies the shared tenant lock key and lock-before-write ordering', () => {
  assert.match(postflight, /insert_trigger_uses_tenant_lock_key/);
  assert.match(postflight, /snapshot_export_rpc_uses_tenant_lock_key/);
  assert.match(postflight, /snapshot_export_lock_precedes_count/);
  assert.match(postflight, /atomic_import_rpc_uses_tenant_lock_key/);
  assert.match(postflight, /atomic_import_lock_precedes_insert/);
  assert.match(postflight, /hashtext\(''ai-credit-ledger:'' \|\| new\.tenant_id::text\)/);
  assert.match(postflight, /hashtext\(''ai-credit-ledger:'' \|\| p_tenant_id::text\)/);
});
