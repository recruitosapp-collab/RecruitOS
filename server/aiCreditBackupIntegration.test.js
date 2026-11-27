import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const cloudStore = await readFile(new URL('./cloudStore.js', import.meta.url), 'utf8')
const serverIndex = await readFile(new URL('./index.js', import.meta.url), 'utf8')
const workerBackupRoutes = await readFile(new URL('../worker-api/backupRoutes.js', import.meta.url), 'utf8')

const validationStart = serverIndex.indexOf('function validBackupPayload(payload)')
const validationEnd = serverIndex.indexOf('  const roleIds = new Set()', validationStart)
const backupValidationBlock = validationStart >= 0 && validationEnd > validationStart
  ? serverIndex.slice(validationStart, validationEnd)
  : ''

const safeReaderStart = cloudStore.indexOf('export async function readCloudAiCreditLedgerForBackup')
const safeReaderEnd = cloudStore.indexOf('\nexport async function reserveCloudAiCredit', safeReaderStart)
const safeReader = safeReaderStart >= 0 && safeReaderEnd > safeReaderStart
  ? cloudStore.slice(safeReaderStart, safeReaderEnd)
  : ''
const importStart = cloudStore.indexOf('export async function importCloudAiCreditLedger')
const importEnd = cloudStore.indexOf('\n}', importStart)
const safeImporter = importStart >= 0 && importEnd > importStart
  ? cloudStore.slice(importStart, importEnd + 2)
  : ''
const backupStart = serverIndex.indexOf('async function backupSnapshot()')
const backupEnd = serverIndex.indexOf('\nfunction validBackupPayload', backupStart)
const backupSnapshot = backupStart >= 0 && backupEnd > backupStart
  ? serverIndex.slice(backupStart, backupEnd)
  : ''
const restoreStart = serverIndex.indexOf("if (request.method === 'POST' && url.pathname === '/api/backup/restore')")
const restoreEnd = serverIndex.indexOf("return send(response, 404, { error: 'Not found.' })", restoreStart)
const restoreRoute = restoreStart >= 0 && restoreEnd > restoreStart
  ? serverIndex.slice(restoreStart, restoreEnd)
  : ''

test('Node cloud backup uses the reservation-quiescent export RPC and strict snapshot validator', () => {
  assert.ok(safeReaderStart >= 0 && safeReaderEnd > safeReaderStart)
  assert.match(safeReader, /rpc\('recruitos_export_ai_credit_ledger_for_backup'/)
  assert.doesNotMatch(safeReader, /\.from\('ai_credit_ledger'\)/)
  assert.match(safeReader, /validateAiCreditLedgerBackupSnapshot\(data, tenantId, limit\)/)
  assert.match(safeReader, /limit < 1 \|\| limit > 10_000/)
})

test('Node cloud restore uses one atomic reservation-aware import RPC and strict input validation', () => {
  assert.ok(importStart >= 0 && importEnd > importStart)
  assert.match(safeImporter, /rpc\('recruitos_import_ai_credit_ledger_for_restore'/)
  assert.doesNotMatch(safeImporter, /\.upsert\(/)
  assert.match(safeImporter, /normalizeAiCreditLedgerRestoreEntries\(entries\)/)
  assert.match(safeImporter, /data\.imported \+ data\.skipped !== rows\.length/)
})

test('Node backup takes the guarded ledger snapshot before private-document writes', () => {
  assert.ok(backupSnapshot.includes('readCloudAiCreditLedgerForBackup()'))
  assert.ok(backupSnapshot.indexOf('readCloudAiCreditLedgerForBackup()') < backupSnapshot.indexOf('secureDocumentList(currentDocuments)'))
  assert.ok(backupSnapshot.indexOf('readCloudAiCreditLedgerForBackup()') < backupSnapshot.indexOf('writeStore(documentsFile, savedDocuments)'))
})

test('Node backup removes the stale JSON ledger copy when the durable ledger snapshot is included', () => {
  assert.match(backupSnapshot, /delete backupSettings\.billing\.aiCreditLedger/)
  assert.match(backupSnapshot, /settings: backupSettings/)
})

test('Node backup audit is recorded only after a successful snapshot', () => {
  const routeStart = serverIndex.indexOf("if (request.method === 'GET' && url.pathname === '/api/backup')")
  const routeEnd = serverIndex.indexOf("if (request.method === 'POST' && url.pathname === '/api/backup/restore')", routeStart)
  const route = serverIndex.slice(routeStart, routeEnd)
  assert.ok(route.indexOf('const backup = await backupSnapshot()') >= 0)
  assert.ok(route.indexOf('persistAuditEvents') > route.indexOf('const backup = await backupSnapshot()'))
})

test('Node restore preflights the guarded import before workspace or file mutation', () => {
  assert.ok(restoreRoute.includes('importCloudAiCreditLedger([])'))
  assert.ok(restoreRoute.indexOf('importCloudAiCreditLedger([])') < restoreRoute.indexOf('writeStore(workspaceFile, input.backup.workspace)'))
  assert.ok(restoreRoute.includes('await importCloudAiCreditLedger(input.backup.aiCreditLedger)'))
  assert.match(restoreRoute, /BACKUP_LEDGER_IMPORT_UNAVAILABLE/)
})

test('Worker backup and restore retain their reservation-safe adapter boundary', () => {
  assert.match(workerBackupRoutes, /readAiCreditLedgerForBackup\(\)/)
  assert.match(workerBackupRoutes, /importAiCreditLedger\(\[\]\)/)
  assert.match(workerBackupRoutes, /stores\.importAiCreditLedger\(backupData\.aiCreditLedger\)/)
})

test('cloud restore validates durable ledger rows before any restore-side mutation', () => {
  assert.match(serverIndex, /import \{ normalizeAiCreditLedgerRestoreEntries \} from '\.\/aiCreditBackupValidation\.js'/)
  assert.ok(validationStart >= 0 && validationEnd > validationStart)
  assert.match(backupValidationBlock, /if \(cloudPersistenceEnabled\)[\s\S]*normalizeAiCreditLedgerRestoreEntries\(payload\.aiCreditLedger\)/)
  assert.match(backupValidationBlock, /catch \{[\s\S]*return false/)
  assert.ok(restoreRoute.indexOf('validBackupPayload(input.backup)') >= 0)
  assert.ok(restoreRoute.indexOf('validBackupPayload(input.backup)') < restoreRoute.indexOf('importCloudAiCreditLedger([])'))
  assert.ok(restoreRoute.indexOf('validBackupPayload(input.backup)') < restoreRoute.indexOf('writeStore(workspaceFile, input.backup.workspace)'))
})

test('local backup refuses invalid ledger rows instead of silently omitting history', () => {
  assert.match(backupSnapshot, /const sourceLedger = settings\.billing\?\.aiCreditLedger \|\| \[\]/)
  assert.match(backupSnapshot, /assertAiCreditLedgerIntegrity\(sourceLedger\)/)
  assert.match(backupSnapshot, /refusing to create an incomplete backup/)
})

test('local restore uses strict ledger integrity validation before mutation', () => {
  assert.match(backupValidationBlock, /assertAiCreditLedgerIntegrity\(payload\.aiCreditLedger\)/)
  assert.match(backupValidationBlock, /const ids = new Set\(\)/)
  assert.match(backupValidationBlock, /const keys = new Set\(\)/)
  assert.match(backupValidationBlock, /ids\.has\(entry\.id\) \|\| keys\.has\(entry\.idempotencyKey\)/)
  assert.ok(restoreRoute.indexOf('validBackupPayload(input.backup)') < restoreRoute.indexOf('writeStore(workspaceFile, input.backup.workspace)'))
})

test('local AI-credit accounting never normalizes away corrupt rows before use', () => {
  assert.match(serverIndex, /assertAiCreditLedgerIntegrity/)
  assert.doesNotMatch(serverIndex, /normalizeAiCreditLedger\\(/)
  assert.match(serverIndex, /const ledger = assertAiCreditLedgerIntegrity\\(billing\\.aiCreditLedger \\|\\| \\[\\]\\)/)
  assert.match(serverIndex, /const freshLedger = assertAiCreditLedgerIntegrity\\(freshSettings\\.billing\\?\\.aiCreditLedger \\|\\| \\[\\]\\)/)
  assert.match(serverIndex, /assertAiCreditLedgerIntegrity\\(savedSettings\\.billing\\?\\.aiCreditLedger \\|\\| \\[\\]\\)/)
})
