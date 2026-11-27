import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [script, sql] = await Promise.all([
  readFile(new URL('../scripts/renderDataBackup.js', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/verification/render_backup_scope_postflight.sql', import.meta.url), 'utf8'),
])

test('every tenant relation in the exporter has an explicit schema-scope classification', () => {
  const tableBlock = script.match(/const TABLES = \[([\s\S]*?)\n\]/)?.[1]
  assert.ok(tableBlock, 'backup relation allowlist must remain discoverable')
  const relations = [...tableBlock.matchAll(/\['([a-z_]+)',\s*'([a-z_]+)'/g)].map((match) => [match[1], match[2]])
  assert.ok(relations.length > 0)
  for (const [table, scopeColumn] of relations) {
    assert.ok(sql.includes(`('${table}', '${scopeColumn}', 'tenant-relation')`), `${table} must be classified by ${scopeColumn}`)
  }
})

test('all currently observed public tables have an explicit backup disposition', () => {
  const expected = [
    "('agencies', 'id', 'tenant-row')",
    "('workspace_stores', 'tenant_id', 'tenant-store')",
    "('workspace_memberships', 'tenant_id', 'tenant-relation')",
    "('recruitos_sessions', 'tenant_id', 'tenant-relation')",
    "('ai_credit_ledger', 'tenant_id', 'tenant-relation')",
    "('platform_workspace_controls', 'tenant_id', 'tenant-relation')",
    "('platform_admin_audit_events', 'target_tenant_id', 'tenant-relation')",
    "('platform_admins', null, 'global-excluded')",
  ]
  for (const entry of expected) assert.ok(sql.includes(entry), `missing backup disposition: ${entry}`)
})

test('unknown or missing public tables block backup and the postflight is read-only', () => {
  assert.match(sql, /'expected-table-missing'/)
  assert.match(sql, /'unclassified-tenant-table'/)
  assert.match(sql, /'unclassified-public-table'/)
  assert.match(sql, /blocks_tenant_backup/)
  const executable = sql.replace(/^\s*--.*$/gm, '').trim()
  assert.match(executable, /^with\b/i)
  assert.doesNotMatch(executable, /\b(insert|update|delete|merge|create|alter|drop|truncate|grant|revoke)\b/i)
})
