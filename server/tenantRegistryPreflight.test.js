import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const preflightSql = await readFile(
  new URL('../supabase/verification/tenant_registry_preflight.sql', import.meta.url),
  'utf8',
)

function withoutSqlComments(value) {
  return value
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*--.*$/gm, '')
}

test('tenant registry preflight is a single read-only query', () => {
  const executableSql = withoutSqlComments(preflightSql).trim()

  assert.match(executableSql, /^with\s+/i)
  assert.doesNotMatch(
    executableSql,
    /^\s*(?:create|alter|drop|truncate|insert|update|delete|grant|revoke|comment|do|call|copy|vacuum|refresh)\b/im,
  )
  assert.doesNotMatch(
    executableSql,
    /\b(?:create\s+table|alter\s+table|drop\s+table|insert\s+into|delete\s+from|grant\s+|revoke\s+)\b/i,
  )
})

test('tenant registry preflight reports legacy, registry, and session schema readiness', () => {
  for (const table of [
    'agencies',
    'workspace_stores',
    'workspace_memberships',
    'platform_admins',
    'platform_admin_audit_events',
    'platform_tenants',
    'platform_tenant_memberships',
    'platform_plans',
    'platform_tenant_sessions',
  ]) {
    assert.ok(preflightSql.includes(`'${table}'`), `missing table check: ${table}`)
  }

  assert.match(preflightSql, /information_schema\.columns/)
  assert.match(preflightSql, /to_regclass\(/)
  assert.match(preflightSql, /supabase_migrations\.schema_migrations/)
  assert.match(preflightSql, /platform_tenant_memberships', 'email', 'text', 'YES'/)
  assert.match(preflightSql, /NOT_READY/)
  assert.match(preflightSql, /NOT_VERIFIABLE/)
})

test('tenant registry preflight checks RLS and denies direct browser-role table grants', () => {
  assert.match(preflightSql, /relrowsecurity/)
  assert.match(preflightSql, /information_schema\.table_privileges/)
  assert.match(preflightSql, /'PUBLIC', 'ANON', 'AUTHENTICATED'/)
  assert.match(preflightSql, /'SERVICE_ROLE'/)
  assert.match(preflightSql, /client_table_privileges/)
  assert.match(preflightSql, /service_role_access/)
})
