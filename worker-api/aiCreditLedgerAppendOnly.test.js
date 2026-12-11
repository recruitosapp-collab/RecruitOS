import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migrationUrl = new URL('../supabase/migrations/20261126223000_recruitos_ai_credit_ledger_append_only.sql', import.meta.url);
const postflightUrl = new URL('../supabase/verification/ai_credit_ledger_append_only_postflight.sql', import.meta.url);
const [migration, postflight] = await Promise.all([
  readFile(migrationUrl, 'utf8'),
  readFile(postflightUrl, 'utf8'),
]);

test('AI credit ledger migration rejects UPDATE and DELETE through a fixed-path trigger', () => {
  assert.match(migration, /create or replace function public\.recruitos_ai_credit_ledger_reject_mutation\(\)/i);
  assert.match(migration, /security invoker/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.match(migration, /raise exception[\s\S]*using errcode = '55000'/i);
  assert.match(migration, /before update or delete on public\.ai_credit_ledger/i);
  assert.doesNotMatch(migration, /security definer/i);
});

test('AI credit ledger runtime privileges are limited to SELECT and INSERT for service_role', () => {
  assert.match(migration, /revoke all privileges on table public\.ai_credit_ledger\s+from public, anon, authenticated, service_role/i);
  assert.match(migration, /grant select, insert on table public\.ai_credit_ledger to service_role/i);
  assert.match(migration, /revoke all privileges on function public\.recruitos_ai_credit_ledger_reject_mutation\(\)\s+from public, anon, authenticated, service_role/i);
  assert.match(migration, /alter table public\.ai_credit_ledger enable row level security/i);
});

test('append-only postflight is read-only and verifies trigger, RLS and role grants', () => {
  assert.doesNotMatch(postflight, /^\s*(insert|update|delete|alter|create|drop|grant|revoke|truncate)\b/gim);
  for (const check of [
    'table_exists',
    'row_level_security_enabled',
    'append_only_update_delete_trigger_enabled',
    'service_role_select',
    'service_role_insert',
    'service_role_no_update',
    'service_role_no_delete',
    'service_role_no_truncate',
    'anon_no_table_access',
    'authenticated_no_table_access',
  ]) {
    assert.match(postflight, new RegExp(check));
  }
});
