import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../scripts/platform-foundation-postflight.sql', import.meta.url), 'utf8');
const executableSql = sql.replace(/--.*$/gm, '').trim();

test('platform database postflight is one read-only catalog query', () => {
  assert.match(executableSql, /^WITH\s+table_audit\s+AS\s*\(/i);
  assert.equal((executableSql.match(/;/g) || []).length, 1);
  assert.doesNotMatch(executableSql, /\b(?:INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE|CALL|DO|COPY|SET)\s+/i);
});

test('postflight covers table RLS, policies, and browser/service-role grants', () => {
  for (const token of ['pg_class', 'pg_namespace', 'pg_policy', 'relrowsecurity', 'relforcerowsecurity', 'has_table_privilege']) {
    assert.match(executableSql, new RegExp(`\\b${token}\\b`, 'i'));
  }
  for (const role of ['anon', 'authenticated', 'service_role']) assert.match(executableSql, new RegExp(`'${role}'`, 'i'));
});

test('postflight covers SECURITY DEFINER function search paths and execute grants', () => {
  for (const token of ['pg_proc', 'prosecdef', 'proconfig', 'has_function_privilege', 'pg_get_function_identity_arguments']) {
    assert.match(executableSql, new RegExp(`\\b${token}\\b`, 'i'));
  }
});

test('postflight reports RLS bypass and public schema privileges without reading application rows', () => {
  for (const token of ['pg_roles', 'rolbypassrls', 'has_schema_privilege']) {
    assert.match(executableSql, new RegExp(`\\b${token}\\b`, 'i'));
  }
  assert.doesNotMatch(executableSql, /\b(?:workspace_stores|agencies|recruitos_sessions)\s*\b/i);
  assert.doesNotMatch(executableSql, /pg_get_functiondef/i);
});
