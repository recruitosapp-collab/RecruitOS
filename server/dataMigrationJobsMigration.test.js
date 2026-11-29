import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../supabase/migrations/20261128100000_recruitos_data_migration_jobs.sql', import.meta.url), 'utf8');
const formats = readFileSync(new URL('../worker-api/dataMigrationFormats.js', import.meta.url), 'utf8');
const worker = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
const migrationRoutes = readFileSync(new URL('../worker-api/dataMigrationRoutes.js', import.meta.url), 'utf8');
const routeConfig = readFileSync(new URL('../worker-api/routeConfig.js', import.meta.url), 'utf8');
const legacyFallback = readFileSync(new URL('../worker-api/legacyFallback.js', import.meta.url), 'utf8');
const dataMigrationPanel = readFileSync(new URL('../src/DataMigrationPanel.jsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const wrangler = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');

test('migration creates tenant-scoped job, chunk and append-only event tables', () => {
  for (const table of ['data_migration_jobs','data_migration_job_chunks','data_migration_job_events']) {
    assert.ok(sql.includes('create table if not exists public.' + table));
    assert.ok(sql.includes('alter table public.' + table + ' enable row level security'));
    assert.ok(sql.includes('alter table public.' + table + ' force row level security'));
    assert.ok(sql.includes('revoke all on table public.' + table + ' from public, anon, authenticated, service_role'));
  }
  assert.ok(sql.includes('create unique index if not exists data_migration_jobs_tenant_idempotency_uidx'));
  assert.ok(sql.includes('on public.data_migration_jobs (tenant_id, idempotency_key)'));
  assert.ok(sql.includes('foreign key (tenant_id, job_id) references public.data_migration_jobs(tenant_id, id)'));
});

test('job chunks are ordered, bounded, tenant-bound and append-only', () => {
  assert.ok(sql.includes("chunk_kind text not null check (chunk_kind in ('source','preview','artifact','errors'))"));
  assert.ok(sql.includes('chunk_index integer not null check (chunk_index >= 0 and chunk_index < 1000)'));
  assert.ok(sql.includes('pg_column_size(payload) <= 450000'));
  assert.ok(sql.includes('Migration chunks must be uploaded in order without gaps'));
  assert.ok(sql.includes("p_chunk_kind = 'errors' and v_job.operation <> 'import'"));
  assert.ok(sql.includes("'errorChunks'"));
  assert.ok(sql.includes('data_migration_job_chunks_append_only'));
  assert.ok(sql.includes('data_migration_job_events_append_only'));
});

test('all job RPCs are SECURITY DEFINER with a pinned search_path and service-role-only execute', () => {
  const names = [
    'recruitos_create_data_migration_job',
    'recruitos_read_data_migration_store_snapshot',
    'recruitos_purge_expired_data_migration_payloads',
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
    const tag = name === 'recruitos_read_data_migration_store_snapshot'
      ? '$migration_read$;' : name === 'recruitos_purge_expired_data_migration_payloads'
        ? '$migration_purge$;' : '$$;';
    const end = sql.indexOf(tag, start);
    assert.ok(end > start, name + ' must have a complete function body');
    const body = sql.slice(start, end);
    assert.match(body, /security definer/i, name + ' must be SECURITY DEFINER');
    assert.match(body, /set search_path = pg_catalog, pg_temp/i, name + ' must pin search_path');
    assert.ok(sql.includes('grant execute on function public.' + name + '('));
  }
});

test('import commit atomically checks workspace, documents and audit versions', () => {
  const start = sql.indexOf('create or replace function public.recruitos_apply_data_migration_import');
  const body = sql.slice(start, sql.indexOf('$$;', start));
  assert.match(body, /pg_advisory_xact_lock/);
  assert.match(body, /v_job\.status <> 'previewed'/);
  assert.match(body, /updated_at is not distinct from p_expected_workspace_updated_at/);
  assert.match(body, /updated_at is not distinct from p_expected_documents_updated_at/);
  assert.match(body, /updated_at is not distinct from p_expected_audit_updated_at/);
  assert.match(body, /status='completed'/);
  assert.match(body, /import_committed/);
});

test('migration has balanced SQL dollar quoting and no duplicate RPC definitions', () => {
  assert.equal((sql.split('$$').length - 1) % 2, 0);
  const definitions = [...sql.matchAll(/create or replace function public\.(recruitos_[a-z0-9_]+)/g)].map((match) => match[1]);
  assert.equal(definitions.length, new Set(definitions).size);
});

test('migration contains no seed data and exposes only tenant-scoped persistence RPCs', () => {
  assert.doesNotMatch(sql, /insert into public\.(agencies|workspace_stores|data_migration_jobs)\s*values/i);
  assert.match(sql, /p_tenant_id uuid/);
  assert.match(sql, /where tenant_id=p_tenant_id/);
  assert.match(sql, /revoke all on table public/);
});


test('database accepts only the generic adapter families and never advertises vendor-specific connectors', () => {
  assert.ok(sql.includes("source_system in ('generic','generic-ats','generic-hrms','generic-crm')"));
  assert.ok(sql.includes("p_source_system not in ('generic','generic-ats','generic-hrms','generic-crm')"));
});

test('request hash constraint is syntactically complete and chunk retry is checksum-idempotent', () => {
  assert.ok(sql.includes("request_hash ~ '^[0-9a-f]{64}$'"));
  const start = sql.indexOf('create or replace function public.recruitos_append_data_migration_chunk');
  const end = sql.indexOf('$$;', start);
  const body = sql.slice(start, end);
  assert.ok(body.includes('v_existing.checksum <> p_checksum'));
  assert.equal(body.includes('v_existing.payload <> p_payload'), false);
});

test('workspace snapshots are restricted to tenant-scoped RPC store keys', () => {
  const start = sql.indexOf('create or replace function public.recruitos_read_data_migration_store_snapshot');
  const end = sql.indexOf('$migration_read$;', start);
  const body = sql.slice(start, end);
  assert.ok(body.includes('p_tenant_id uuid'));
  assert.ok(body.includes("p_store_key not in ('workspace','documents','audit-events')"));
  assert.ok(body.includes('where tenant_id = p_tenant_id and store_key = p_store_key'));
  assert.match(body, /security definer/i);
  assert.match(body, /set search_path = pg_catalog, pg_temp/i);
});

test('expired migration payloads can only be purged by the privileged retention RPC', () => {
  const triggerStart = sql.indexOf('create or replace function public.recruitos_reject_data_migration_history_mutation');
  const triggerEnd = sql.indexOf('$$;', triggerStart);
  const triggerBody = sql.slice(triggerStart, triggerEnd);
  assert.ok(triggerBody.includes("current_setting('app.recruitos_data_migration_purge', true) = 'on'"));
  const purgeStart = sql.indexOf('create or replace function public.recruitos_purge_expired_data_migration_payloads');
  const purgeEnd = sql.indexOf('$migration_purge$;', purgeStart);
  const purgeBody = sql.slice(purgeStart, purgeEnd);
  assert.ok(purgeBody.includes('expires_at <= now()'));
  assert.ok(purgeBody.includes('delete from public.data_migration_job_chunks'));
  assert.ok(purgeBody.includes("status = 'expired'"));
  assert.ok(purgeBody.includes('payload_purged'));
  assert.ok(sql.includes('grant execute on function public.recruitos_purge_expired_data_migration_payloads(integer) to service_role'));
});

test('migration dollar-quote tags remain balanced', () => {
  for (const tag of ['$$', '$migration_read$', '$migration_purge$']) {
    assert.equal((sql.split(tag).length - 1) % 2, 0, tag + ' must be balanced');
  }
});

test('data migration is registered in the canonical Worker dispatcher and owner-only Admin panel', () => {
  assert.match(worker, /resolveEnabledRouteConfig/);
  assert.match(worker, /route\\.group === 'data-migration'/);
  assert.match(routeConfig, /group: 'data-migration'/);
  assert.match(worker, /handleDataMigrationRoute/);
  assert.match(worker, /createDataMigrationRepository/);
  assert.match(worker, /encryptionKey: runtimeBindings\.documentEncryptionKey/);
  assert.match(worker, /createPrivateDocumentRepository/);
  assert.match(worker, /createBackupIntegrityService/);
  assert.match(worker, /async scheduled\(controller, env, ctx\)/);
  assert.match(worker, /purgeExpiredDataMigrationPayloads/);
  assert.match(worker, /RECRUITOS_DATA_MIGRATION_RETENTION_ENABLED/);
  assert.match(routeConfig, /RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED/);
  assert.ok(legacyFallback.includes("WORKER_ONLY_PUBLIC_API_ROOTS"));
  assert.ok(legacyFallback.includes("'/api/integrations'"));
  assert.match(migrationRoutes, /authenticateOwner/);
  assert.match(migrationRoutes, /actor\.isOwner !== true/);
  assert.match(dataMigrationPanel, /api\/integrations\/data-migration\/jobs/);
  assert.match(app, /Integrations & Data Migration/);
  assert.match(app, /DataMigrationPanel/);
  assert.match(app, /user\.isOwner/);
  assert.ok(wrangler.includes('"crons": ["0 * * * *"]'));
});

test('database job RPC accepts every first-class portable entity type', () => {
  const formatList = formats.match(/DATA_MIGRATION_ENTITY_TYPES = Object.freeze\(\[([\s\S]*?)\]\)/);
  assert.ok(formatList, 'portable entity registry must exist');
  const formatEntities = [...formatList[1].matchAll(/'([a-z]+)'/g)].map((match) => match[1]).sort();
  const start = sql.indexOf('if p_entity_type is not null and p_entity_type not in (');
  assert.ok(start >= 0, 'entity allowlist must exist in the job creation RPC');
  const end = sql.indexOf(') then', start);
  assert.ok(end > start, 'entity allowlist must be complete');
  const sqlEntities = [...sql.slice(start, end).matchAll(/'([a-z]+)'/g)].map((match) => match[1]).sort();
  assert.deepEqual(sqlEntities, formatEntities);
  assert.ok(formatEntities.includes('submissions'));
});
