import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { persistCollectionFinanceWorkspace } from './collectionFinancePersistence.js'

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218'
const snapshot = () => ({
  workspaceData: {
    Invoices: [],
    Collections: [],
    BankStatementImports: [],
  },
})

test('persists a tenant-scoped collection snapshot through the atomic RPC', async () => {
  let call
  const result = await persistCollectionFinanceWorkspace({
    rpc: async (name, args) => {
      call = { name, args }
      return { data: { ok: true, payment_count: 1, allocation_count: 2 } }
    },
    tenantId,
    expectedWorkspace: snapshot(),
    nextWorkspace: snapshot(),
  })
  assert.equal(call.name, 'recruitos_record_collection_finance')
  assert.equal(call.args.p_tenant_id, tenantId)
  assert.deepEqual(call.args.p_expected_workspace, snapshot())
  assert.deepEqual(call.args.p_next_workspace, snapshot())
  assert.equal(result.payment_count, 1)
})

test('rejects an unavailable RPC before attempting a workspace write', async () => {
  await assert.rejects(
    persistCollectionFinanceWorkspace({ tenantId, nextWorkspace: snapshot() }),
    (error) => error.code === 'COLLECTION_FINANCE_RPC_UNAVAILABLE',
  )
})

test('rejects invalid or missing request-scoped tenant IDs', async () => {
  await assert.rejects(
    persistCollectionFinanceWorkspace({ rpc: async () => ({ data: { ok: true } }), tenantId: 'tenant-a', nextWorkspace: snapshot() }),
    (error) => error.code === 'COLLECTION_FINANCE_TENANT_INVALID',
  )
})

test('rejects a non-object expected snapshot', async () => {
  await assert.rejects(
    persistCollectionFinanceWorkspace({ rpc: async () => ({ data: { ok: true } }), tenantId, expectedWorkspace: [], nextWorkspace: snapshot() }),
    (error) => error.code === 'COLLECTION_FINANCE_SNAPSHOT_INVALID',
  )
})

test('requires invoice, collection and bank statement registers', async () => {
  await assert.rejects(
    persistCollectionFinanceWorkspace({ rpc: async () => ({ data: { ok: true } }), tenantId, nextWorkspace: { workspaceData: { Collections: [] } } }),
    (error) => error.code === 'COLLECTION_FINANCE_SNAPSHOT_INVALID',
  )
})

test('rejects duplicate or missing payment IDs', async () => {
  const next = snapshot()
  next.workspaceData.Collections = [{ id: 'pay-1' }, { id: 'pay-1' }]
  await assert.rejects(
    persistCollectionFinanceWorkspace({ rpc: async () => ({ data: { ok: true } }), tenantId, nextWorkspace: next }),
    (error) => error.code === 'COLLECTION_FINANCE_SNAPSHOT_INVALID',
  )
})

test('bounds split payment allocations before the database call', async () => {
  const next = snapshot()
  next.workspaceData.Collections = [{ id: 'pay-1', allocations: Array.from({ length: 51 }, (_, i) => ({ invoiceId: 'inv-' + i, amount: 1 })) }]
  await assert.rejects(
    persistCollectionFinanceWorkspace({ rpc: async () => ({ data: { ok: true } }), tenantId, nextWorkspace: next }),
    (error) => error.code === 'COLLECTION_FINANCE_LIMIT_EXCEEDED',
  )
})

test('preserves database conflict codes while returning a safe message', async () => {
  await assert.rejects(
    persistCollectionFinanceWorkspace({
      rpc: async () => ({ error: { code: '40001', message: 'internal database detail' } }),
      tenantId,
      nextWorkspace: snapshot(),
    }),
    (error) => error.code === '40001' && !error.message.includes('internal database detail'),
  )
})

test('fails closed when the RPC does not confirm an atomic commit', async () => {
  await assert.rejects(
    persistCollectionFinanceWorkspace({ rpc: async () => ({ data: { ok: false } }), tenantId, nextWorkspace: snapshot() }),
    (error) => error.code === 'COLLECTION_FINANCE_PERSISTENCE_INVALID',
  )
})

test('migration defines tenant-scoped immutable payment and allocation ledgers', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127001000_recruitos_payment_allocation_ledger.sql', import.meta.url), 'utf8')
  assert.match(sql, /create table if not exists public\.payments/i)
  assert.match(sql, /create table if not exists public\.payment_allocations/i)
  assert.match(sql, /create table if not exists public\.payment_events/i)
  assert.match(sql, /enable row level security/i)
  assert.match(sql, /recruitos_reject_payment_allocation_mutation/i)
  assert.match(sql, /recruitos_reject_payment_event_mutation/i)
})

test('migration binds bank statement matches to normalized tenant payments', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127001000_recruitos_payment_allocation_ledger.sql', import.meta.url), 'utf8')
  assert.match(sql, /bank_statement_rows_payment_fk/i)
  assert.match(sql, /references public\.payments \(tenant_id, payment_id\)/i)
  assert.match(sql, /recruitos_link_bank_statement_payment/i)
  assert.match(sql, /recruitos_link_bank_statement_event_payment/i)
  assert.match(sql, /bank_statement_event_payment_links/i)
  assert.match(sql, /legacy_projection/i)
  assert.match(sql, /immutable bank statement event payment link conflicts/i)
})

test('migration uses one service-role RPC for workspace, allocations and bank matching', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127001000_recruitos_payment_allocation_ledger.sql', import.meta.url), 'utf8')
  assert.match(sql, /recruitos_record_collection_finance/i)
  assert.match(sql, /security definer/i)
  assert.match(sql, /auth\.role\(\).*service_role/is)
  assert.match(sql, /recruitos_record_bank_statement_reconciliation/i)
  assert.match(sql, /v_bank_result ->> 'ok'/i)
  assert.match(sql, /is distinct from p_expected_workspace/i)
  assert.match(sql, /active payment allocations exceed/i)
  assert.match(sql, /grant execute on function public\.recruitos_record_collection_finance.*to service_role/is)
})

test('Node and cloud store route collection writes through the atomic adapter', async () => {
  const server = await readFile(new URL('./index.js', import.meta.url), 'utf8')
  const cloud = await readFile(new URL('./cloudStore.js', import.meta.url), 'utf8')
  assert.match(server, /writeCloudCollectionFinanceWorkspace/)
  assert.match(server, /collectionFinanceChanged/)
  assert.match(cloud, /persistCollectionFinanceWorkspace/)
  assert.match(cloud, /recruitos_record_collection_finance/)
})


test('migration protects receipt evidence and matches void actor/time to server audit metadata', async () => {
  const sql = await readFile(new URL('../supabase/migrations/20261127001000_recruitos_payment_allocation_ledger.sql', import.meta.url), 'utf8')
  assert.match(sql, /receipt_document_id text/i)
  assert.match(sql, /v_voided_at is distinct from v_updated_at/i)
  assert.match(sql, /void_reason is not null/i)
})

test('legacy payment projection preflight is read-only and reports unresolved invoice links', async () => {
  const sql = await readFile(new URL('../supabase/verification/payment_allocation_ledger_preflight.sql', import.meta.url), 'utf8')
  assert.match(sql, /Allocation does not resolve to exactly one invoice/)
  assert.match(sql, /Payment allocations do not sum to the receipt amount/)
  assert.match(sql, /Matched bank row has no workspace receipt/)
  assert.match(sql, /Bank statement event has no workspace receipt/)
  assert.match(sql, /Matched bank row references a voided payment receipt/)
  assert.doesNotMatch(sql, /\b(insert into|update public|delete from|alter table|create table|drop table)\b/i)
})


test('payment ledger postflight verifies historical bank event links and is read-only', async () => {
  const sql = await readFile(new URL('../supabase/verification/payment_allocation_ledger_postflight.sql', import.meta.url), 'utf8')
  assert.match(sql, /bank_statement_event_payment_links_table_exists/)
  assert.match(sql, /authenticated_cannot_read_bank_event_links/)
  assert.match(sql, /authenticated_cannot_read_bank_event_links/)
  assert.match(sql, /bank_statement_events_waiting_for_payment_link/)
  assert.match(sql, /bank_statement_event_payment_links_mismatched/)
  assert.doesNotMatch(sql, /\b(insert into|update public|delete from|alter table|create table|drop table)\b/i)
})
