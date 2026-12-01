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
    assert.ok(executableSql.toLowerCase().includes(token.toLowerCase()), \`missing catalog token: \${token}\`);
  }
  for (const role of ['anon', 'authenticated', 'service_role']) assert.ok(executableSql.includes(\`'\${role}'\`));
});

test('postflight covers SECURITY DEFINER function search paths and execute grants', () => {
  for (const token of ['pg_proc', 'prosecdef', 'proconfig', 'has_function_privilege', 'pg_get_function_identity_arguments']) {
    assert.ok(executableSql.toLowerCase().includes(token.toLowerCase()), \`missing function-audit token: \${token}\`);
  }
});

test('postflight reports RLS bypass and public/storage schema privileges without reading application rows', () => {
  for (const token of ['pg_roles', 'rolbypassrls', 'has_schema_privilege', 'storage_schema_create', 'storage_schema_usage']) {
    assert.ok(executableSql.toLowerCase().includes(token.toLowerCase()), \`missing role-audit token: \${token}\`);
  }
  assert.doesNotMatch(executableSql, /\b(?:workspace_stores|agencies|recruitos_sessions)\s*\b/i);
  assert.doesNotMatch(executableSql, /pg_get_functiondef/i);
});

test('postflight audits Storage bucket privacy, limits, table policies and all CRUD grants', () => {
  for (const token of [
    'storage_table_audit',
    'storage_bucket_audit',
    'storage.buckets',
    'file_size_limit',
    'allowed_mime_types',
    'polpermissive',
    'polcmd',
    'polroles',
    'polqual',
    'polwithcheck',
    'anon_delete',
    'authenticated_delete',
    'service_role_delete',
  ]) {
    assert.ok(executableSql.toLowerCase().includes(token.toLowerCase()), \`missing Storage audit token: \${token}\`);
  }
});

test('postflight never reads Storage object rows or file metadata', () => {
  assert.doesNotMatch(executableSql, /\bFROM\s+storage\.objects\b/i);
  assert.doesNotMatch(executableSql, /\bJOIN\s+storage\.objects\b/i);
  assert.match(executableSql, /n\.nspname\s*=\s*'storage'/i);
  assert.match(executableSql, /c\.relname\s+IN\s*\(\s*'buckets'\s*,\s*'objects'\s*\)/i);
});
