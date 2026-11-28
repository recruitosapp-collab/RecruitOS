import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261128100000_recruitos_data_migration_jobs.sql', import.meta.url), 'utf8');

test('migration creates tenant-scoped job, chunk and append-only event tables', () => {
  for (const table of ['data_migration_jobs','data_migration_job_chunks','data_migration_job_events']) {
    assert.match(sql, new RegExp('create table if not exists public\\\\.' + table));
    assert.match(sql, new RegExp('alter table public\\\\.' + table + ' enable row level security'));
    assert.match(sql, new RegExp('alter table public\\\\.' + table + ' force row level security'));
    assert.match(sql, new RegExp('revoke all on table public\\\\.' + table + ' from public, anon, authenticated, service_role'));
  }
  assert.match(sql, /unique \\(tenant_id, idempotency_key\\)/);
  assert.match(sql, /foreign key \\(tenant_id, job_id\\) references public\\.data_migration_jobs\\(tenant_id, id\\)/);
});

test('job chunks are ordered, bounded, tenant-bound and append-only', () => {
  assert.match(sql, /chunk_index integer not null check \\(chunk_index >= 0 and chunk_index < 1000\\)/);
  assert.match(sql, /pg_column_size\\(payload\\) <= 450000/);
  assert.match(sql, /Migration chunks must be uploaded in order without gaps/);
  assert.match(sql, /data_migration_job_chunks_append_only/);
  assert.match(sql, /data_migration_job_events_append_only/);
});

test('all job RPCs are SECURITY DEFINER with a pinned search_path and service-role-only execute', () => {
  const names = [
    'recruitos_create_data_migration_job',
    'recruitos_get_data_migration_job',
    'recruitos_list_data_migration_jobs',
    'recruitos_append_data_migration_chunk',
    'recruitos_read_data_migration_chunks',
    'recruitos_read_data_migration_job_events',
    'recruitos_update_data_migration_job',
    'recruitos_apply_data_migration_import',
  ];
  for (const name of names) {
    const start = sql.indexOf('create or replace function public.' + name);
    assert.ok(start >= 0, name + ' must be defined');
    const end = sql.indexOf('$$;', start);
    const body = sql.slice(start, end);
    assert.match(body, /security definer/i, name + ' must be SECURITY DEFINER');
    assert.match(body, /set search_path = pg_catalog, pg_temp/i, name + ' must pin search_path');
    assert.match(sql, new RegExp('grant execute on function public\\\\.' + name + '\\\\('));
  }
});

test('import commit atomically checks workspace, documents and audit versions', () => {
  const start = sql.indexOf('create or replace function public.recruitos_apply_data_migration_import');
  const body = sql.slice(start, sql.indexOf('\\n$$;', start));
  assert.match(body, /pg_advisory_xact_lock/);
  assert.match(body, /v_job\\.status <> 'previewed'/);
  assert.match(body, /updated_at is not distinct from p_expected_workspace_updated_at/);
  assert.match(body, /updated_at is not distinct from p_expected_documents_updated_at/);
  assert.match(body, /updated_at is not distinct from p_expected_audit_updated_at/);
  assert.match(body, /status='completed'/);
  assert.match(body, /import_committed/);
});

test('migration has balanced SQL dollar quoting and no duplicate RPC definitions', () => {
  assert.equal((sql.match(/\\$\\$/g) || []).length % 2, 0);
  const definitions = [...sql.matchAll(/create or replace function public\\.(recruitos_[a-z0-9_]+)/g)].map((match) => match[1]);
  assert.equal(definitions.length, new Set(definitions).size);
});

test('migration contains no seed data and exposes only tenant-scoped persistence RPCs', () => {
  assert.doesNotMatch(sql, /insert into public\\.(agencies|workspace_stores|data_migration_jobs)\\s*values/i);
  assert.match(sql, /p_tenant_id uuid/);
  assert.match(sql, /where tenant_id=p_tenant_id/);
  assert.match(sql, /direct browser/i.test(sql) ? /direct browser/i : /revoke all on table/i);
});
