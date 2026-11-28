import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationPath = new URL('../supabase/migrations/20261128070000_recruitos_privacy_request_worker_api.sql', import.meta.url);

test('creates tenant-scoped privacy requests and append-only event tables', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  assert.match(sql, /create table if not exists public\.privacy_requests/i);
  assert.match(sql, /create table if not exists public\.privacy_request_events/i);
  assert.match(sql, /primary key \(tenant_id, request_id\)/i);
  assert.match(sql, /foreign key \(tenant_id, request_id\)/i);
  assert.match(sql, /privacy_request_events_append_only/i);
  assert.match(sql, /revoke all on table public\.privacy_requests from public, anon, authenticated, service_role/i);
  assert.match(sql, /revoke all on table public\.privacy_request_events from public, anon, authenticated, service_role/i);
});

test('exposes only service-role RPCs with pinned search paths and explicit tenant filters', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  for (const name of ['recruitos_privacy_create_request', 'recruitos_privacy_get_request', 'recruitos_privacy_list_requests', 'recruitos_privacy_transition_request']) {
    assert.match(sql, new RegExp('create or replace function public\\.' + name, 'i'));
    assert.match(sql, new RegExp('grant execute on function public\\.' + name, 'i'));
  }
  assert.match(sql, /create or replace function public\\.recruitos_privacy_create_request\\(\\s*p_tenant_id uuid,\\s*p_idempotency_key text,\\s*p_request_hash text,\\s*p_request jsonb/i);
  }
  assert.equal((sql.match(/set search_path = pg_catalog, public, pg_temp/gi) || []).length >= 6, true);
  assert.match(sql, /tenant_id = p_tenant_id/i);
  assert.match(sql, /auth\.role\(\).*service_role/is);
});

test('transition locks tenant and request, checks optimistic version and appends one event', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  assert.match(sql, /from public\.agencies where id = p_tenant_id for update/i);
  assert.match(sql, /from public\.privacy_requests[\s\S]*for update/i);
  assert.match(sql, /p_expected_updated_at/i);
  assert.match(sql, /p_expected_event_count/i);
  assert.match(sql, /jsonb_array_length\(p_events\) <> 1/i);
  assert.match(sql, /insert into public\.privacy_request_events/i);
  assert.match(sql, /unique \(tenant_id, idempotency_key\)/i);
  assert.match(sql, /on conflict \(tenant_id, idempotency_key\) do nothing/i);
  assert.match(sql, /p_idempotency_key text/i);
  assert.match(sql, /p_request_hash text/i);
  assert.match(sql, /v_current_event_count <> v_stored_event_count/i);
});

test('list RPC enforces bounded pagination and supported filters', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  assert.match(sql, /p_limit not between 1 and 50/i);
  assert.match(sql, /p_offset not between 0 and 500000/i);
  assert.match(sql, /request_type = p_request_type/i);
  assert.match(sql, /status = p_status/i);
});
