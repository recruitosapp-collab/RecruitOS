import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { persistBankStatementWorkspace } from './bankStatementPersistence.js'

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const expectedWorkspace = { workspaceData: { Collections: [], BankStatementImports: [] } }
const nextWorkspace = { workspaceData: { Collections: [], BankStatementImports: [{ id: 'statement-1', rows: [{ id: 'row-1' }] }] } }

test('persists a tenant-bound workspace and bank statement projection through one RPC', async () => {
  let call
  const result = await persistBankStatementWorkspace({
    rpc: async (...args) => {
      call = args
      return { data: { ok: true, idempotent: false, import_count: 1, row_count: 1 }, error: null }
    },
    tenantId: tenantId.toUpperCase(),
    expectedWorkspace,
    nextWorkspace,
  })
  assert.equal(call[0], 'recruitos_record_bank_statement_reconciliation')
  assert.deepEqual(call[1], {
    p_tenant_id: tenantId,
    p_expected_workspace: expectedWorkspace,
    p_next_workspace: nextWorkspace,
  })
  assert.equal(result.ok, true)
  assert.equal(result.import_count, 1)
})

test('accepts an idempotent RPC replay without creating a second event', async () => {
  const result = await persistBankStatementWorkspace({
    rpc: async () => ({ data: { ok: true, idempotent: true, import_count: 1, row_count: 1 }, error: null }),
    tenantId,
    expectedWorkspace,
    nextWorkspace,
  })
  assert.equal(result.idempotent, true)
})

test('rejects an invalid tenant before calling the database', async () => {
  let called = false
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => { called = true }, tenantId: 'not-a-tenant', expectedWorkspace, nextWorkspace }),
    (error) => error.code === 'BANK_STATEMENT_TENANT_INVALID',
  )
  assert.equal(called, false)
})

test('rejects malformed workspace snapshots and missing import arrays', async () => {
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({}), tenantId, expectedWorkspace, nextWorkspace: [] }),
    (error) => error.code === 'BANK_STATEMENT_SNAPSHOT_INVALID',
  )
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({}), tenantId, expectedWorkspace, nextWorkspace: { workspaceData: { Collections: [] } } }),
    (error) => error.code === 'BANK_STATEMENT_LIMIT_EXCEEDED',
  )
})

test('rejects imports without row arrays and enforces the aggregate row limit', async () => {
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({}), tenantId, nextWorkspace: { workspaceData: { Collections: [], BankStatementImports: [{ id: 'bad' }] } } }),
    (error) => error.code === 'BANK_STATEMENT_SNAPSHOT_INVALID',
  )
  const tooManyRows = { workspaceData: { Collections: [], BankStatementImports: [{ id: 'large', rows: Array.from({ length: 10_001 }, (_, index) => ({ id: String(index) })) }] } }
  const oversizedImport = { workspaceData: { Collections: [], BankStatementImports: [{ id: 'large', rows: Array.from({ length: 2_001 }, (_, index) => ({ id: String(index) })) }] } }
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({}), tenantId, nextWorkspace: oversizedImport }),
    (error) => error.code === 'BANK_STATEMENT_LIMIT_EXCEEDED',
  )
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({}), tenantId, nextWorkspace: tooManyRows }),
    (error) => error.code === 'BANK_STATEMENT_LIMIT_EXCEEDED',
  )
})

test('maps optimistic conflicts without hiding the database error code', async () => {
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({ data: null, error: { code: '40001' } }), tenantId, expectedWorkspace, nextWorkspace }),
    (error) => error.code === '40001',
  )
})

test('fails closed when the relational migration or RPC is unavailable', async () => {
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({ data: null, error: { code: 'PGRST202' } }), tenantId, expectedWorkspace, nextWorkspace }),
    (error) => error.code === 'PGRST202',
  )
  await assert.rejects(
    persistBankStatementWorkspace({ rpc: async () => ({ data: { ok: false }, error: null }), tenantId, expectedWorkspace, nextWorkspace }),
    (error) => error.code === 'BANK_STATEMENT_PERSISTENCE_INVALID',
  )
})

test('requires a callable database adapter', async () => {
  await assert.rejects(
    persistBankStatementWorkspace({ tenantId, expectedWorkspace, nextWorkspace }),
    (error) => error.code === 'BANK_STATEMENT_RPC_UNAVAILABLE',
  )
})

test('cloud and Node workspace routes use the atomic bank statement persistence path', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const cloudStore = await readFile(join(root, 'server/cloudStore.js'), 'utf8')
  const server = await readFile(join(root, 'server/index.js'), 'utf8')
  assert.match(cloudStore, /persistBankStatementWorkspace/)
  assert.match(cloudStore, /tenantId:\s*activeTenantId\(\)/)
  assert.match(server, /writeCloudBankStatementWorkspace/)
  assert.match(server, /cloudPersistenceEnabled\s*&&\s*bankStatementChanged/)
  assert.match(server, /bankStatementPersistenceError/)
  assert.match(server, /No workspace changes were saved/)
})

test('allows an authenticated actor to re-match a row after an owner reversal', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const source = await readFile(join(root, 'server/bankStatementReconciliation.js'), 'utf8')
  assert.match(source, /oldStatus === 'Reversed' && nextStatus === 'Matched'[\s\S]*?validateReceiptMatch\(row, statement, collections, previousImports, actor\)/)
  assert.doesNotMatch(source, /validateReceiptMatch\(row, statement, collections, previousImports, id, actor\)/)
})

test('migration creates tenant-scoped relational imports, rows and append-only events', async () => {
  const root = fileURLToPath(new URL('../', import.meta.url))
  const migration = await readFile(join(root, 'supabase/migrations/20261126230000_recruitos_bank_statement_reconciliation.sql'), 'utf8')
  assert.match(migration, /create table if not exists public\.bank_statement_imports/i)
  assert.match(migration, /create table if not exists public\.bank_statement_rows/i)
  assert.match(migration, /create table if not exists public\.bank_statement_events/i)
  assert.match(migration, /enable row level security/i)
  assert.match(migration, /revoke all on table public\.bank_statement_imports/i)
  assert.match(migration, /create unique index[\s\S]*?where status = 'Matched'/i)
  assert.match(migration, /before update or delete[\s\S]*?recruitos_guard_bank_statement_row/i)
  assert.match(migration, /before update or delete[\s\S]*?recruitos_reject_bank_statement_event_mutation/i)
  assert.match(migration, /recruitos_record_bank_statement_reconciliation/i)
  assert.match(migration, /workspaceData,Collections/)
  assert.match(migration, /v_receipt_amount/)
  assert.match(migration, /source_snapshot = v_import - 'rows' - 'history'/)
  assert.match(migration, /bank_statement_rows_one_active_receipt_match_idx/)
  assert.match(migration, /exactly one tenant-local collection receipt/i)
  assert.match(migration, /exact normalized reference/i)
  assert.match(migration, /one and 2,000 rows/i)
  assert.match(migration, /matched_count = \(select count\(\*\)::integer/i)
  assert.match(migration, /security definer/i)
  assert.match(migration, /set search_path = pg_catalog, public, pg_temp/i)
  assert.match(migration, /auth\.role\(\)/i)
  assert.match(migration, /for update/i)
  assert.match(migration, /is distinct from p_expected_workspace/i)
  assert.match(migration, /grant execute on function public\.recruitos_record_bank_statement_reconciliation/i)
})
