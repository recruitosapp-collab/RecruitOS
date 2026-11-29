import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/20261128122000_recruitos_data_migration_commit_reconciliation.sql', import.meta.url), 'utf8');
const baseMigration = readFileSync(new URL('../supabase/migrations/20261128100000_recruitos_data_migration_jobs.sql', import.meta.url), 'utf8');

test('reconciliation RPC serializes on the exact tenant lock used by import commit', () => {
  const lock = "pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recruitos-data-migration:' || p_tenant_id::text, 0))";
  assert.ok(baseMigration.includes(lock));
  assert.match(migration, /pg_catalog\.pg_advisory_xact_lock\s*\(\s*pg_catalog\.hashtextextended\('recruitos-data-migration:'\s*\|\|\s*p_tenant_id::text,\s*0\)\s*\)/);
});

test('reconciliation locks and returns only the requested tenant import job', () => {
  assert.match(migration, /where tenant_id = p_tenant_id and id = p_job_id\s+for update/i);
  assert.match(migration, /v_job\.operation <> 'import'/);
  assert.match(migration, /'settled', true/);
  assert.match(migration, /'job', pg_catalog\.to_jsonb\(v_job\)/);
});

test('reconciliation is read-only and fails closed for invalid requests', () => {
  const start = migration.indexOf('create or replace function public.recruitos_reconcile_data_migration_import');
  const end = migration.indexOf('$$;', start);
  const body = migration.slice(start, end);
  assert.match(body, /security definer/i);
  assert.match(body, /set search_path = pg_catalog, pg_temp/i);
  assert.match(body, /p_tenant_id is null or p_job_id is null/);
  assert.doesNotMatch(body, /\b(insert\s+into|update\s+public\.|delete\s+from)\b/i);
});

test('reconciliation RPC is executable only by the service role', () => {
  assert.match(migration, /revoke all on function public\.recruitos_reconcile_data_migration_import\(uuid,uuid\)\s+from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant execute on function public\.recruitos_reconcile_data_migration_import\(uuid,uuid\)\s+to service_role/i);
});

test('migration has balanced SQL dollar quoting', () => {
  assert.equal((migration.split('$$').length - 1) % 2, 0);
});
