import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261128220000_recruitos_requirement_registry_detail_read.sql', import.meta.url), 'utf8');
const postflight = readFileSync(new URL('../supabase/verification/requirement_registry_detail_read_postflight.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../supabase/verification/requirement_registry_detail_read_rollback.sql', import.meta.url), 'utf8');

test('Requirements detail RPC is service-role-only, tenant-scoped and search-path pinned', () => {
  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /coalesce\(auth\.role\(\), ''\) <> 'service_role'/i);
  assert.match(migration, /from public\.agencies where id = p_tenant_id for share/i);
  assert.match(migration, /from public\.workspace_stores\s+where tenant_id = p_tenant_id and store_key = 'workspace'\s+for share/i);
  assert.match(migration, /where r\.tenant_id = p_tenant_id\s+and r\.requirement_id = p_record_id/i);
  assert.match(migration, /r\.source_snapshot = item\.value/i);
  assert.match(migration, /recruitos_list_requirement_registry/i);
});

test('detail RPC reconciles the full source ID set and returns bounded, metadata-only history', () => {
  assert.match(migration, /count\(distinct nullif\(btrim\(value ->> 'id'\), ''\)\)/i);
  assert.match(migration, /v_registry_count <> v_expected_count/i);
  assert.match(migration, /limit 50/i);
  assert.match(migration, /'changedFields', history\.changed_fields/i);
  assert.match(migration, /'occurredAt', history\.occurred_at/i);
  assert.doesNotMatch(migration, /'actorId'\s*,\s*history\.actor_id/i);
  assert.doesNotMatch(migration, /'eventSnapshot'\s*,\s*history\.event_snapshot/i);
  assert.match(migration, /grant execute on function public\.recruitos_get_requirement_registry_record\(uuid, text\)\s+to service_role/i);
});

test('postflight is read-only and rollback drops only the new detail RPC', () => {
  assert.match(postflight, /select\s+p\.oid::regprocedure/i);
  assert.doesNotMatch(postflight, /\b(insert|update|delete|drop|alter)\s+/i);
  assert.match(rollback, /^-- DISPOSABLE STAGING ONLY[\s\S]*drop function if exists public\.recruitos_get_requirement_registry_record\(uuid, text\);\s*$/i);
});
