import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261128100000_recruitos_platform_workspace_controls_atomic.sql', import.meta.url),
  'utf8',
);

test('platform controls RPC is SECURITY DEFINER with a fixed safe search path', () => {
  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = pg_catalog, public, pg_temp/i);
});

test('platform controls RPC rechecks active platform-admin authorization inside the transaction', () => {
  assert.match(migration, /from public\.platform_admins[\s\S]*?where email = v_actor and status = 'active'[\s\S]*?for share/i);
  assert.match(migration, /PLATFORM_ADMIN_REVOKED/);
});

test('platform controls RPC serializes tenant-scoped idempotent updates', () => {
  assert.match(migration, /pg_advisory_xact_lock\s*\(/i);
  assert.match(migration, /platform_admin_audit_idempotency_idx/);
  assert.match(migration, /IDEMPOTENCY_KEY_REUSED/);
  assert.match(migration, /request_hash/);
  assert.match(migration, /result_snapshot/);
});

test('controls, settings projection and audit insert share one transaction function', () => {
  const controlsWrite = migration.indexOf('insert into public.platform_workspace_controls');
  const settingsWrite = migration.indexOf('insert into public.workspace_stores');
  const auditWrite = migration.indexOf('insert into public.platform_admin_audit_events');
  assert.ok(controlsWrite > 0);
  assert.ok(settingsWrite > controlsWrite);
  assert.ok(auditWrite > settingsWrite);
  assert.match(migration, /on conflict \(tenant_id\) do update/i);
  assert.match(migration, /on conflict \(tenant_id, store_key\) do update/i);
});

test('feature overrides are constrained to the Node API allowlist and value vocabulary', () => {
  for (const key of [
    'dashboard', 'crm', 'agreements', 'requirements', 'ats', 'interviews', 'placements',
    'replacementTracking', 'invoices', 'collections', 'recruiterManagement', 'vendorManagement',
    'hierarchy', 'rolePermissions', 'reports', 'exports', 'bulkOperations', 'automation',
  ]) assert.ok(migration.includes("'" + key + "'"), 'missing feature key ' + key);
  assert.match(migration, /'basic', 'limited', 'standard', 'full', 'configurable', 'advanced'/);
});

test('RPC execution is revoked from public client roles and granted only to service_role', () => {
  assert.match(migration, /revoke all on function public\.recruitos_update_platform_workspace_controls[\s\S]*?from public, anon, authenticated/i);
  assert.match(migration, /grant execute on function public\.recruitos_update_platform_workspace_controls[\s\S]*?to service_role/i);
});
