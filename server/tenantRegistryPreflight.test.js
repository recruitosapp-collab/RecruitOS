import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const preflightSql = await readFile(
  new URL('../supabase/verification/tenant_registry_preflight.sql', import.meta.url),
  'utf8',
)
const dataPreflightSql = await readFile(
  new URL('../supabase/verification/tenant_registry_data_preflight.sql', import.meta.url),
  'utf8',
)

function withoutSqlComments(value) {
  return value
    .replace(/\\/\\*[\\s\\S]*?\\*\\//g, '')
    .replace(/^\\s*--.*$/gm, '')
}

function assertReadOnlySingleQuery(sql, label) {
  const executableSql = withoutSqlComments(sql).trim()

  assert.match(executableSql, /^with\\s+/i, `${label} must be a single WITH query`)
  assert.doesNotMatch(
    executableSql,
    /^\\s*(?:create|alter|drop|truncate|insert|update|delete|grant|revoke|comment|do|call|copy|vacuum|refresh)\\b/im,
    `${label} must not start with a mutating statement`,
  )
  assert.doesNotMatch(
    executableSql,
    /\\b(?:create\\s+table|alter\\s+table|drop\\s+table|insert\\s+into|delete\\s+from|grant\\s+|revoke\\s+)\\b/i,
    `${label} must not contain schema, data, or privilege mutations`,
  )
  assert.equal((executableSql.match(/;/g) || []).length, 1, `${label} must contain exactly one statement`)
}

test('tenant registry schema preflight is a single read-only query', () => {
  assertReadOnlySingleQuery(preflightSql, 'tenant registry schema preflight')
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

  assert.match(preflightSql, /information_schema\\.columns/)
  assert.match(preflightSql, /to_regclass\\(/)
  assert.match(preflightSql, /supabase_migrations\\.schema_migrations/)
  assert.match(preflightSql, /platform_tenant_memberships', 'email', 'text', 'YES'/)
  assert.match(preflightSql, /NOT_READY/)
  assert.match(preflightSql, /NOT_VERIFIABLE/)
})

test('tenant registry preflight checks RLS and denies direct browser-role table grants', () => {
  assert.match(preflightSql, /relrowsecurity/)
  assert.match(preflightSql, /information_schema\\.table_privileges/)
  assert.match(preflightSql, /'PUBLIC', 'ANON', 'AUTHENTICATED'/)
  assert.match(preflightSql, /'SERVICE_ROLE'/)
  assert.match(preflightSql, /client_table_privileges/)
  assert.match(preflightSql, /service_role_access/)
})

test('legacy tenant data preflight is a single read-only query', () => {
  assertReadOnlySingleQuery(dataPreflightSql, 'legacy tenant data preflight')
})

test('legacy tenant data preflight detects source rows lost by tenant mapping', () => {
  assert.match(dataPreflightSql, /public\\.workspace_stores/)
  assert.match(dataPreflightSql, /public\\.workspace_memberships/)
  assert.match(dataPreflightSql, /public\\.agencies/)
  assert.match(dataPreflightSql, /orphan_workspace_stores/)
  assert.match(dataPreflightSql, /orphan_workspace_memberships/)
  assert.match(dataPreflightSql, /not exists\\s*\\(/i)
})

test('legacy tenant data preflight safely identifies duplicate and lossy membership mappings', () => {
  assert.match(dataPreflightSql, /case\\s+when user_id ~\\*/i)
  assert.match(dataPreflightSql, /then user_id::uuid/i)
  assert.match(dataPreflightSql, /duplicate_mappable_memberships/)
  assert.match(dataPreflightSql, /having count\\(\\*\\) > 1/i)
  assert.match(dataPreflightSql, /non_uuid_membership_user_ids/)
  assert.match(dataPreflightSql, /fallback_membership_roles/)
  assert.match(dataPreflightSql, /non_active_membership_statuses/)
  assert.match(dataPreflightSql, /REVIEW_REQUIRED/)
})
