import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(
  new URL('../supabase/migrations/20261128100000_recruitos_platform_workspace_controls_atomic.sql', import.meta.url),
  'utf8',
);

test('platform controls RPC is SECURITY DEFINER with a fixed safe search path', () => {
  assert.match(migration, /security definer/i);
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
});

test('SECURITY DEFINER RPC excludes application schemas from search_path and qualifies every table', () => {
  assert.match(migration, /set search_path = pg_catalog, pg_temp/i);
  assert.doesNotMatch(migration, /set search_path\\s*=\\s*pg_catalog\\s*,\\s*public\\b/i);
  assert.match(migration, /from public\\.platform_admins/i);
  assert.match(migration, /from public\\.agencies/i);
  assert.match(migration, /insert into public\\.platform_workspace_controls/i);
  assert.match(migration, /insert into public\\.workspace_stores/i);
  assert.match(migration, /insert into public\\.platform_admin_audit_events/i);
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


function assertSqlLexicallyClosed(sql) {
  let state = 'normal';
  let dollarTag = '';
  for (let index = 0; index < sql.length;) {
    if (state === 'line-comment') {
      if (sql[index] === '\n') state = 'normal';
      index += 1;
      continue;
    }
    if (state === 'block-comment') {
      if (sql.startsWith('*/', index)) { state = 'normal'; index += 2; }
      else index += 1;
      continue;
    }
    if (state === 'single-quote') {
      if (sql[index] === "'") {
        if (sql[index + 1] === "'") { index += 2; continue; }
        state = 'normal';
      }
      index += 1;
      continue;
    }
    if (state === 'double-quote') {
      if (sql[index] === '"') {
        if (sql[index + 1] === '"') { index += 2; continue; }
        state = 'normal';
      }
      index += 1;
      continue;
    }
    if (state === 'dollar-quote') {
      if (sql.startsWith(dollarTag, index)) {
        index += dollarTag.length;
        dollarTag = '';
        state = 'normal';
      } else index += 1;
      continue;
    }
    if (sql.startsWith('--', index)) { state = 'line-comment'; index += 2; continue; }
    if (sql.startsWith('/*', index)) { state = 'block-comment'; index += 2; continue; }
    if (sql[index] === "'") { state = 'single-quote'; index += 1; continue; }
    if (sql[index] === '"') { state = 'double-quote'; index += 1; continue; }
    if (sql[index] === '$') {
      const match = sql.slice(index).match(/^\$[A-Za-z_][A-Za-z0-9_]*\$|^\$\$/);
      if (match) { dollarTag = match[0]; state = 'dollar-quote'; index += dollarTag.length; continue; }
    }
    index += 1;
  }
  assert.equal(state, 'normal', 'SQL contains an unterminated quote or comment');
}

test('migration contains one complete RPC and anchored idempotency/hash guards', () => {
  assert.equal((migration.match(/create or replace function public\.recruitos_update_platform_workspace_controls/gi) || []).length, 1);
  assert.equal((migration.match(/\$function\$/g) || []).length, 2);
  assert.match(migration, /p_idempotency_key\s*!~\s*'\^\[-A-Za-z0-9._:\]\{16,128\}\$'/);
  assert.match(migration, /p_request_hash\s*!~\s*'\^\[a-f0-9\]\{64\}\$'/);
  assertSqlLexicallyClosed(migration);
  assert.ok(migration.trimEnd().endsWith("in one transaction.';"), 'migration must end after the function comment');
});
