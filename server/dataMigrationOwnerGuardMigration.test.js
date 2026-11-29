import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261129170000_recruitos_data_migration_atomic_owner_guard.sql', import.meta.url), 'utf8');
const jobsSql = await readFile(new URL('../supabase/migrations/20261128100000_recruitos_data_migration_jobs.sql', import.meta.url), 'utf8');

const wrappers = [
  ['recruitos_create_data_migration_job_authorized', 'recruitos_create_data_migration_job'],
  ['recruitos_get_data_migration_job_authorized', 'recruitos_get_data_migration_job'],
  ['recruitos_list_data_migration_jobs_authorized', 'recruitos_list_data_migration_jobs'],
  ['recruitos_read_data_migration_store_snapshot_authorized', 'recruitos_read_data_migration_store_snapshot'],
  ['recruitos_append_data_migration_chunk_authorized', 'recruitos_append_data_migration_chunk'],
  ['recruitos_read_data_migration_chunks_authorized', 'recruitos_read_data_migration_chunks'],
  ['recruitos_read_data_migration_job_events_authorized', 'recruitos_read_data_migration_job_events'],
  ['recruitos_update_data_migration_job_authorized', 'recruitos_update_data_migration_job'],
  ['recruitos_apply_data_migration_import_authorized', 'recruitos_apply_data_migration_import'],
  ['recruitos_reconcile_data_migration_import_authorized', 'recruitos_reconcile_data_migration_import'],
];

function functionBody(name) {
  const start = sql.indexOf('create or replace function public.' + name);
  assert.ok(start >= 0, name + ' must be created');
  const end = sql.indexOf('\n$$;', start);
  assert.ok(end > start, name + ' must have a closed function body');
  return sql.slice(start, end + 4);
}

test('every customer-facing migration RPC has a same-transaction owner-authorized wrapper', () => {
  for (const [wrapper, underlying] of wrappers) {
    const body = functionBody(wrapper);
    const assertion = body.indexOf('perform public.recruitos_assert_integration_owner(p_tenant_id, p_actor_user_id)');
    const delegation = body.indexOf('public.' + underlying + '(');
    assert.ok(assertion > 0, wrapper + ' must assert the active owner membership');
    assert.ok(delegation > assertion, wrapper + ' must hold the assertion lock through the underlying operation');
    assert.match(body, /security definer/i);
    assert.match(body, /set search_path = pg_catalog, pg_temp/i);
  }
});


test('append-chunk owner wrapper forwards the verified actor UUID to the underlying persistence operation', () => {
  const body = functionBody('recruitos_append_data_migration_chunk_authorized');
  assert.match(body, /public\.recruitos_append_data_migration_chunk\(\s*p_tenant_id,\s*p_actor_user_id,\s*p_job_id/);
});

test('direct service-role execution of unguarded customer-facing RPCs is revoked', () => {
  for (const [, underlying] of wrappers) {
    assert.match(sql, new RegExp('revoke execute on function public\\.' + underlying + '\\([^;]+\\) from service_role', 'i'));
  }
});

test('only service_role can execute the authorized wrappers', () => {
  for (const [wrapper] of wrappers) {
    assert.match(sql, new RegExp('revoke all on function public\\.' + wrapper + '\\([^;]+\\) from public, anon, authenticated, service_role', 'i'));
    assert.match(sql, new RegExp('grant execute on function public\\.' + wrapper + '\\([^;]+\\) to service_role', 'i'));
  }
});

test('platform payload purge remains separate from customer owner operations', () => {
  const start = jobsSql.indexOf('create or replace function public.recruitos_purge_expired_data_migration_payloads');
  assert.ok(start >= 0, 'the privileged retention RPC must remain in the base jobs migration');
  const end = jobsSql.indexOf('$migration_purge$;', start);
  assert.ok(end > start, 'the retention RPC body must be complete');
  const purgeBody = jobsSql.slice(start, end);
  assert.match(purgeBody, /p_limit integer/);
  assert.doesNotMatch(purgeBody, /p_actor_user_id/);
  assert.ok(jobsSql.includes('grant execute on function public.recruitos_purge_expired_data_migration_payloads(integer) to service_role'));
  assert.equal(sql.includes('create or replace function public.recruitos_purge_expired_data_migration_payloads'), false);
});
