import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../supabase/migrations/20261129180000_recruitos_data_migration_attachment_manifest.sql', import.meta.url), 'utf8');

function functionBody(name) {
  const start = sql.indexOf('create or replace function public.' + name);
  assert.ok(start >= 0, name + ' must be created or replaced');
  const end = sql.indexOf('\n$$;', start);
  assert.ok(end > start, name + ' must have a closed function body');
  return sql.slice(start, end + 4);
}

test('attachment manifest chunks extend only the tenant-scoped encrypted migration chunk kind allowlist', () => {
  assert.match(sql, /chunk_kind in \('source','preview','artifact','errors','attachments'\)/);
  assert.match(sql, /pg_column_size\(p_payload\) > 450000/);
  assert.match(sql, /p_checksum !~ '\^\[0-9a-f\]\{64\}\$'/);
});

test('attachment manifests can only be appended to import jobs and remain ordered/idempotent', () => {
  const body = functionBody('recruitos_append_data_migration_chunk');
  assert.match(body, /p_chunk_kind in \('preview','errors','attachments'\) and v_job\.operation <> 'import'/);
  assert.match(body, /p_chunk_index > v_inserted/);
  assert.match(body, /v_existing\.checksum <> p_checksum/);
  assert.match(body, /when p_chunk_kind='attachments' then 'attachmentChunks'/);
  assert.match(body, /insert into public\.data_migration_job_events/);
});


test('chunk append audit records the current authorized owner rather than the original job creator', async () => {
  const body = functionBody('recruitos_append_data_migration_chunk');
  assert.match(body, /p_actor_user_id uuid/);
  assert.match(body, /values \\(p_tenant_id,p_job_id,p_actor_user_id,'chunk_stored'/);
  assert.doesNotMatch(body, /values \\(p_tenant_id,p_job_id,v_job\\.actor_user_id,'chunk_stored'/);
  assert.match(sql, /drop function if exists public\\.recruitos_append_data_migration_chunk\\(uuid,uuid,text,integer,text,jsonb\\)/);
  assert.match(sql, /revoke all on function public\\.recruitos_append_data_migration_chunk\\(uuid,uuid,uuid,text,integer,text,jsonb\\)[\\s\\S]+from public, anon, authenticated, service_role/);
  const guard = await readFile(new URL('../supabase/migrations/20261129170000_recruitos_data_migration_atomic_owner_guard.sql', import.meta.url), 'utf8');
  const start = guard.indexOf('create or replace function public.recruitos_append_data_migration_chunk_authorized');
  const end = guard.indexOf('\\n$;', start);
  const wrapper = guard.slice(start, end + 4);
  assert.match(wrapper, /p_tenant_id, p_actor_user_id, p_job_id, p_chunk_kind/);
});

test('attachment manifest persistence remains inside the existing owner-authorized append RPC path', async () => {
  const guard = await readFile(new URL('../supabase/migrations/20261129170000_recruitos_data_migration_atomic_owner_guard.sql', import.meta.url), 'utf8');
  assert.match(guard, /recruitos_append_data_migration_chunk_authorized/);
  assert.match(guard, /revoke execute on function public\.recruitos_append_data_migration_chunk\(/);
  assert.match(guard, /grant execute on function public\.recruitos_append_data_migration_chunk_authorized\(/);
});
