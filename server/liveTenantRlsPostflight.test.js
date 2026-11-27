import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const sql = await readFile(
  new URL('../supabase/verification/live_tenant_rls_grants_postflight.sql', import.meta.url),
  'utf8',
);
const executableSql = sql.replace(/--[^\n]*/g, '').trim();

const expectedTables = [
  'agencies',
  'workspace_stores',
  'ai_credit_ledger',
  'workspace_memberships',
  'platform_admins',
  'platform_admin_audit_events',
  'platform_workspace_controls',
  'recruitos_sessions',
];

const tablePrivileges = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];

test('live tenant RLS postflight is one read-only catalog query', () => {
  assert.match(executableSql, /^with\s+expected_tables\s*\(/i);
  assert.equal((executableSql.match(/;/g) || []).length, 1);

  const mutationStatements = [
    /\bINSERT\s+INTO\b/i,
    /\bUPDATE\s+[\w."]+\s+SET\b/i,
    /\bDELETE\s+FROM\b/i,
    /\bCREATE\s+(?:TABLE|POLICY|FUNCTION|INDEX)\b/i,
    /\bALTER\s+TABLE\b/i,
    /\bDROP\s+(?:TABLE|POLICY|FUNCTION|INDEX)\b/i,
    /\bTRUNCATE\s+TABLE\b/i,
    /\bGRANT\b/i,
    /\bREVOKE\b/i,
    /\bCALL\b/i,
    /\bDO\s+\$/i,
  ];
  for (const pattern of mutationStatements) assert.doesNotMatch(executableSql, pattern);
  assert.doesNotMatch(executableSql, /\b(?:FROM|JOIN)\s+public\./i);
});

test('postflight covers all eight tables in the live inventory', () => {
  const tableBlock = executableSql.match(
    /expected_tables\s*\(\s*table_name\s*\)\s+as\s*\(\s*values([\s\S]*?)\s*\),\s*role_state/i,
  )?.[1];
  assert.ok(tableBlock, 'Expected table inventory CTE is missing.');
  const actualTables = [...tableBlock.matchAll(/\('([a-z_]+)'\)/g)].map((match) => match[1]);
  assert.deepEqual(actualTables, expectedTables);
});

test('postflight reports RLS enabled/forced state and policy exposure', () => {
  assert.match(executableSql, /relrowsecurity/i);
  assert.match(executableSql, /relforcerowsecurity/i);
  assert.match(executableSql, /pg_policies/i);
  assert.match(executableSql, /client_policy_count/i);
  assert.match(executableSql, /client_policy_names/i);
});

test('postflight checks all direct browser-role table privileges', () => {
  for (const role of ['anon', 'authenticated']) {
    for (const privilege of tablePrivileges) {
      assert.ok(
        executableSql.includes("has_table_privilege('" + role + "', t.table_oid, '" + privilege + "')"),
        'Missing ' + role + ' ' + privilege + ' check',
      );
    }
  }
});

test('postflight reports service-role privileges and RLS bypass capability', () => {
  assert.match(executableSql, /rolbypassrls/i);
  assert.match(executableSql, /service_role_bypassrls/i);
  for (const privilege of tablePrivileges) {
    assert.ok(
      executableSql.includes("has_table_privilege('service_role', t.table_oid, '" + privilege + "')"),
      'Missing service_role ' + privilege + ' report',
    );
  }
});

test('postflight distinguishes missing schema, unsafe grants and review-only policies', () => {
  for (const status of ['NOT_READY', 'FAIL', 'REVIEW', 'PASS']) {
    assert.ok(executableSql.includes("'" + status + "'"), 'Missing ' + status + ' result');
  }
  assert.match(executableSql, /table_oid is null/i);
  assert.match(executableSql, /service_role_bypassrls/i);
});
