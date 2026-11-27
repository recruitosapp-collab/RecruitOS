import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('requirement migration enforces tenant FKs, RLS, immutable history and service-role RPC', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127043000_recruitos_requirement_registry.sql', import.meta.url), 'utf8')
  for (const token of [
    'create table if not exists public.requirements',
    'create table if not exists public.requirement_events',
    'foreign key (tenant_id, client_id)',
    'foreign key (tenant_id, agreement_id, agreement_version)',
    'requirements_tenant_code_ci_uq',
    'enable row level security',
    'recruitos_guard_requirement_row',
    'one-time agreement link requires a versioned terms snapshot',
    'Requirement agreement snapshot must exactly match the immutable agreement version terms.',
    'recruitos_reject_requirement_event_mutation',
    'recruitos_record_requirement_registry',
    "coalesce(auth.role(), '') <> 'service_role'",
    'recruitos_record_agreement_registry',
    'for update',
    'source_snapshot',
    'grant execute on function public.recruitos_record_requirement_registry',
  ]) assert.ok(sql.toLowerCase().includes(token.toLowerCase()), token)
})

test('preflight and postflight scripts are read-only', async () => {
  const preflight = await readFile(new URL('../supabase/verification/requirement_registry_preflight.sql', import.meta.url), 'utf8')
  const postflight = await readFile(new URL('../supabase/verification/requirement_registry_postflight.sql', import.meta.url), 'utf8')
  for (const sql of [preflight, postflight]) {
    assert.match(sql.trim().toLowerCase(), /^--[\s\S]*?select/)
    assert.doesNotMatch(sql, /\b(insert|update|delete|alter|create|drop|grant|revoke)\s+/i)
  }
})


test('requirement SECURITY DEFINER and trigger functions pin search_path outside public', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261127043000_recruitos_requirement_registry.sql', import.meta.url), 'utf8')
  assert.match(migration, /create or replace function public\.recruitos_record_requirement_registry[\s\S]*?security definer set search_path = pg_catalog, pg_temp/i)
  assert.doesNotMatch(migration, /set search_path\s*=\s*pg_catalog\s*,\s*public/i)
  assert.match(migration, /create or replace function public\.recruitos_guard_requirement_row[\s\S]*?set search_path = pg_catalog, pg_temp/i)
  assert.match(migration, /create or replace function public\.recruitos_reject_requirement_event_mutation[\s\S]*?set search_path = pg_catalog, pg_temp/i)
  const rpcBody = migration.slice(migration.indexOf('create or replace function public.recruitos_record_requirement_registry'))
  assert.match(rpcBody, /from public\.agencies/)
  assert.match(rpcBody, /from public\.requirements/)
  assert.match(rpcBody, /insert into public\.requirement_events/)
  assert.match(rpcBody, /auth\.role\(\)/)
  const postflight = await readFile(new URL('../supabase/verification/requirement_registry_postflight.sql', import.meta.url), 'utf8')
  assert.match(postflight, /rpc_search_path_pinned/)
  assert.match(postflight, /trigger_search_paths_pinned/)
})


test('all requirement PL/pgSQL function bodies use balanced dollar quoting', async () => {
  const migration = await readFile(new URL('../supabase/migrations/20261127043000_recruitos_requirement_registry.sql', import.meta.url), 'utf8')
  const functions = [
    'recruitos_guard_requirement_row',
    'recruitos_reject_requirement_event_mutation',
    'recruitos_record_requirement_registry',
  ]
  for (const name of functions) {
    const start = migration.indexOf('create or replace function public.' + name)
    assert.notEqual(start, -1, 'missing function ' + name)
    const declaration = migration.indexOf('\ndeclare', start)
    const begin = migration.indexOf('\nbegin', start)
    const bodyStart = declaration > start && (begin < 0 || declaration < begin) ? declaration : begin
    assert.ok(bodyStart > start, 'missing body for ' + name)
    assert.match(migration.slice(start, bodyStart), /\bas\s+\$\$\s*$/i, name + ' must open a $ body')
  }
  assert.doesNotMatch(migration, /\bas\s+\$(?!\$)/i, 'single-dollar AS delimiters are invalid')
  const delimiters = migration.match(/\$\$/g) || []
  assert.equal(delimiters.length % 2, 0, 'all $$ delimiters must be paired')
})
