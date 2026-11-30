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
