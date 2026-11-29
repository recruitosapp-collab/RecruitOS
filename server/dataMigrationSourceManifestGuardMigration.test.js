import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const baseSql = readFileSync(new URL('../supabase/migrations/20261128100000_recruitos_data_migration_jobs.sql', import.meta.url), 'utf8');
const guardSql = readFileSync(new URL('../supabase/migrations/20261128210000_recruitos_data_migration_source_manifest_guard.sql', import.meta.url), 'utf8');

test('new import jobs require a canonical bounded source manifest', () => {
  const start = guardSql.indexOf('create or replace function public.recruitos_guard_data_migration_source_manifest');
  const end = guardSql.indexOf('$$;', start);
  assert.ok(start >= 0 && end > start);
  const body = guardSql.slice(start, end);
  assert.match(body, /new\.operation <> 'import'/);
  assert.match(body, /new\.options -> 'sourceManifest'/);
  assert.match(body, /\(select count\(\*\) from jsonb_object_keys\(v_manifest\)\) <> 4/);
  assert.match(body, /totalBytes/);
  assert.match(body, /chunkCount/);
  assert.match(body, /chunkSha256s/);
  assert.match(body, /sha256/);
  assert.match(body, /v_total_bytes > 50000000/);
  assert.match(body, /v_chunk_count > 200/);
  assert.match(body, /262144/);
});

test('source manifest digests are canonical lowercase SHA-256 values', () => {
  const start = guardSql.indexOf('create or replace function public.recruitos_guard_data_migration_source_manifest');
  const end = guardSql.indexOf('$$;', start);
  const body = guardSql.slice(start, end);
  assert.match(body, /\^\[0-9a-f\]\{64\}\$/);
  assert.match(body, /jsonb_array_elements_text/);
  assert.match(body, /item\.digest is null or item\.digest !~/);
});

test('source manifest cannot be changed after import job creation', () => {
  assert.match(guardSql, /\(old\.options -> 'sourceManifest'\) is distinct from \(new\.options -> 'sourceManifest'\)/);
  assert.match(guardSql, /before insert or update of options on public\.data_migration_jobs/i);
  assert.match(guardSql, /data_migration_jobs_source_manifest_guard/);
});

test('every source chunk index and checksum is checked against its tenant job manifest', () => {
  const start = guardSql.indexOf('create or replace function public.recruitos_guard_data_migration_source_chunk');
  const end = guardSql.indexOf('$$;', start);
  assert.ok(start >= 0 && end > start);
  const body = guardSql.slice(start, end);
  assert.match(body, /where tenant_id = new\.tenant_id and id = new\.job_id/);
  assert.match(body, /new\.chunk_index >= v_chunk_count/);
  assert.match(body, /v_manifest -> 'chunkSha256s' ->> new\.chunk_index/);
  assert.match(body, /v_expected_digest <> new\.checksum/);
  assert.match(guardSql, /before insert on public\.data_migration_job_chunks/i);
});

test('guard functions use pinned search paths and do not grant browser execution', () => {
  for (const name of ['recruitos_guard_data_migration_source_manifest','recruitos_guard_data_migration_source_chunk']) {
    const start = guardSql.indexOf('create or replace function public.' + name);
    const end = guardSql.indexOf('$$;', start);
    const body = guardSql.slice(start, end);
    assert.match(body, /security invoker/i);
    assert.match(body, /set search_path = pg_catalog, pg_temp/i);
    assert.match(guardSql, new RegExp('revoke all on function public\\.' + name + '\\(\\) from public, anon, authenticated, service_role'));
  }
});

test('guard migration changes only migration-job/chunk enforcement and has balanced quoting', () => {
  assert.doesNotMatch(guardSql, /insert into public\.(agencies|workspace_stores|data_migration_jobs)\s*values/i);
  assert.doesNotMatch(guardSql, /update public\.(agencies|workspace_stores)/i);
  assert.equal((guardSql.split('$$').length - 1) % 2, 0);
  assert.ok(baseSql.includes('create table if not exists public.data_migration_jobs'));
  assert.ok(baseSql.includes('create table if not exists public.data_migration_job_chunks'));
});

test('export jobs cannot carry import source manifests', () => {
  const start = guardSql.indexOf('create or replace function public.recruitos_guard_data_migration_source_manifest');
  const end = guardSql.indexOf('$$;', start);
  const body = guardSql.slice(start, end);
  assert.ok(body.includes("if new.operation = 'export' then"));
  assert.ok(body.includes("new.options ? 'sourceManifest'"));
  assert.ok(body.includes("if new.operation <> 'import' then"));
});

test('source chunks are immutable after append except for the privileged expiry purge', () => {
  const start = baseSql.indexOf('create or replace function public.recruitos_reject_data_migration_history_mutation');
  const end = baseSql.indexOf('$$;', start);
  assert.ok(start >= 0 && end > start);
  const body = baseSql.slice(start, end);
  assert.match(body, /tg_op = 'DELETE'/);
  assert.ok(body.includes("current_setting('app.recruitos_data_migration_purge', true) = 'on'"));
  assert.match(body, /raise exception 'RecruitOS data migration history is append-only'/);
  assert.ok(baseSql.includes('before update or delete on public.data_migration_job_chunks'));
  assert.match(baseSql, /data_migration_job_chunks_append_only/);
  assert.ok(baseSql.includes('chunk_index integer not null check (chunk_index >= 0 and chunk_index < 1000)'));
});
