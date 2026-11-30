import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/20261130150000_recruitos_backup_restore_atomic.sql', import.meta.url), 'utf8');

test('backup restore migration is owner-checked and compare-and-swap atomic', () => {
  assert.match(migration, /create or replace function public\.recruitos_restore_workspace_backup_atomic/);
  assert.match(migration, /security definer/);
  assert.match(migration, /workspace_memberships/);
  assert.match(migration, /role_key = 'owner'/);
  assert.match(migration, /store_key = 'users'/);
  assert.match(migration, /for update/);
  assert.match(migration, /p_expected_workspace/);
  assert.match(migration, /p_expected_documents/);
  assert.match(migration, /p_expected_roles/);
  assert.match(migration, /p_expected_settings/);
  assert.match(migration, /reason', 'conflict'/);
});

test('AI ledger restore is bounded, immutable and idempotent', () => {
  assert.match(migration, /jsonb_array_length\(p_ai_credit_ledger\) > 10000/);
  assert.match(migration, /on conflict \(tenant_id, idempotency_key\) do nothing/);
  assert.match(migration, /backup AI credit ledger conflicts with existing tenant history/);
  assert.doesNotMatch(migration, /^\s*delete\s+from\s+public\.ai_credit_ledger/im);
});

test('restore appends audit and grants execution only to service_role', () => {
  assert.match(migration, /v_audit \|\| pg_catalog\.jsonb_build_array\(p_audit_event\)/);
  assert.match(migration, /revoke all on function public\.recruitos_restore_workspace_backup_atomic/);
  assert.match(migration, /to service_role/);
});

test('migration adds no table, policy or RLS changes', () => {
  assert.doesNotMatch(migration, /^\s*create\s+table/im);
  assert.doesNotMatch(migration, /^\s*alter\s+table/im);
  assert.doesNotMatch(migration, /^\s*create\s+policy/im);
  assert.doesNotMatch(migration, /^\s*drop\s+policy/im);
});

test('migration dollar-quoted blocks are balanced and no duplicate SQL follows the final comment', () => {
  assert.equal(migration.split('$migration$').length - 1, 2);
  assert.equal(migration.split('$function$').length - 1, 2);
  const finalComment = migration.slice(migration.indexOf('comment on function public.recruitos_restore_workspace_backup_atomic'));
  assert.ok(finalComment.trimEnd().endsWith(';'));
  assert.ok(finalComment.length < 500);
});

test('ledger credit deltas are integral and range-checked before integer conversion', () => {
  assert.ok(migration.includes("or coalesce(v_entry ->> 'creditsDelta', '') !~ '^-?[0-9]+$'"));
  assert.ok(migration.includes("v_delta_numeric := (v_entry ->> 'creditsDelta')::numeric;"));
  assert.ok(migration.includes('v_delta := v_delta_numeric::integer;'));
  assert.ok(migration.includes('if v_delta = 0'));
  assert.ok(migration.includes("pg_catalog.btrim(coalesce(v_entry ->> 'idempotencyKey', '')) = ''"));
  assert.ok(migration.indexOf('v_delta_numeric < -1000000') < migration.indexOf('v_delta := v_delta_numeric::integer;'));
});

test('database restore preserves the currently locked billing settings, not backup billing', () => {
  assert.ok(migration.includes("v_restored_settings := p_settings || pg_catalog.jsonb_build_object("));
  assert.ok(migration.includes("when pg_catalog.jsonb_typeof(v_settings -> 'billing') = 'object' then v_settings -> 'billing'"));
  assert.ok(migration.includes("'settings', v_restored_settings"));
});
