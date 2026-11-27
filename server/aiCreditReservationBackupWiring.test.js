import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const migration = await readFile(new URL('../supabase/migrations/20261127114000_recruitos_ai_credit_backup_reservation_quiescence.sql', import.meta.url), 'utf8')
const tenantStore = await readFile(new URL('../worker-api/tenantStore.js', import.meta.url), 'utf8')
const backupRoutes = await readFile(new URL('../worker-api/backupRoutes.js', import.meta.url), 'utf8')
const backupRouteTests = await readFile(new URL('../worker-api/backupRoutes.test.js', import.meta.url), 'utf8')
const tenantStoreTests = await readFile(new URL('../worker-api/tenantStore.test.js', import.meta.url), 'utf8')

function body(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = migration.match(new RegExp(`create or replace function public\\.${escaped}\\([\\s\\S]*?as \\$function\\$([\\s\\S]*?)\\$function\\$;`, 'i'))
  assert.ok(match, `${name} must exist`)
  return match[1]
}

test('regular billing reads remain separate from reservation-aware backup snapshots', () => {
  assert.match(tenantStore, /async readAiCreditLedger\(limit = 10_000\)[\s\S]*?recruitos_export_ai_credit_ledger'/)
  assert.match(tenantStore, /async readAiCreditLedgerForBackup\(limit = 10_000\)[\s\S]*?recruitos_export_ai_credit_ledger_for_backup'/)
  assert.match(tenantStoreTests, /reservation-aware backup snapshot RPC/)
  assert.match(tenantStoreTests, /recruitos_import_ai_credit_ledger_for_restore/)
})

test('restore adapter uses the reservation-aware import wrapper', () => {
  assert.match(tenantStore, /recruitos_import_ai_credit_ledger_for_restore/)
  assert.doesNotMatch(tenantStore, /request\('\/rest\/v1\/rpc\/recruitos_import_ai_credit_ledger'/)
})

test('backup route requires a quiescent snapshot before signing or auditing', () => {
  assert.match(backupRoutes, /typeof stores\.readAiCreditLedgerForBackup !== 'function'/)
  assert.match(backupRoutes, /stores\.readAiCreditLedgerForBackup\(\)/)
  const route = backupRoutes.slice(backupRoutes.indexOf("if (request.method === 'GET' && url.pathname === '/api/backup')"), backupRoutes.indexOf("if (request.method === 'POST' && url.pathname === '/api/backup/restore')"))
  assert.ok(route.indexOf('readAiCreditLedgerForBackup') < route.indexOf('backupIntegrity.sign'))
  assert.ok(route.indexOf('readAiCreditLedgerForBackup') < route.indexOf("writeStore('audit-events'"))
  assert.match(backupRouteTests, /fails closed before workspace reads when reservation-safe backup export is unavailable/)
})

test('restore reservation preflight runs before workspace reads and private-file staging', () => {
  const route = backupRoutes.slice(backupRoutes.indexOf("if (request.method === 'POST' && url.pathname === '/api/backup/restore')"))
  assert.ok(route.indexOf('stores.importAiCreditLedger([])') < route.indexOf("stores.readStore('workspace')"))
  assert.ok(route.indexOf('stores.importAiCreditLedger([])') < route.indexOf('stageRestoredDocuments('))
  assert.match(backupRouteTests, /restore preflight rejects an active AI reservation/)
})

test('backup export and restore wrappers lock the tenant before rejecting active reservations', () => {
  for (const name of ['recruitos_export_ai_credit_ledger_for_backup', 'recruitos_import_ai_credit_ledger_for_restore']) {
    const sql = body(name)
    assert.ok(sql.indexOf('pg_advisory_xact_lock') < sql.indexOf('from public.ai_credit_reservations'))
    assert.match(sql, /status = 'reserved'/)
    assert.match(sql, /expires_at > pg_catalog\.statement_timestamp\(\)/)
    assert.ok(sql.indexOf('from public.ai_credit_reservations') < sql.indexOf(name.includes('export') ? 'recruitos_export_ai_credit_ledger(' : 'recruitos_import_ai_credit_ledger('))
  }
})
