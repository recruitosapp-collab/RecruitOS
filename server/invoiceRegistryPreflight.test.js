import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inspectInvoiceRegistry } from './invoiceRegistryPreflight.js'

const invoice = (overrides = {}) => ({
  id: 'invoice-1',
  invoice: 'INV-001',
  clientId: 'client-1',
  client: 'Northstar',
  currency: 'INR',
  status: 'Sent',
  amount: 1080,
  subtotal: 1000,
  gstAmount: 180,
  tdsAmount: 100,
  ...overrides,
})
const workspace = (invoices = [invoice()]) => ({ workspaceData: { Invoices: invoices } })
const payment = (overrides = {}) => ({
  payment_id: 'payment-1',
  client_id: 'client-1',
  amount_minor: 108000,
  currency: 'INR',
  status: 'Recorded',
  ...overrides,
})
const allocation = (overrides = {}) => ({
  payment_id: 'payment-1',
  invoice_id: 'invoice-1',
  invoice_number_snapshot: 'INV-001',
  amount_minor: 108000,
  ...overrides,
})
const codes = (items) => items.map((item) => item.code)

test('accepts a consistent issued invoice and normalized payment allocation', () => {
  const result = inspectInvoiceRegistry({
    workspace: workspace(),
    payments: [payment()],
    allocations: [allocation()],
  })
  assert.equal(result.ready, true)
  assert.equal(result.invoiceCount, 1)
  assert.deepEqual(result.blockers, [])
  assert.deepEqual(result.warnings, [])
})

test('keeps missing legacy client IDs as a manual-mapping warning', () => {
  const result = inspectInvoiceRegistry({ workspace: workspace([invoice({ clientId: '' })]) })
  assert.equal(result.ready, true)
  assert.deepEqual(codes(result.warnings), ['invoice_client_id_requires_manual_mapping'])
})

test('blocks duplicate invoice IDs and case-insensitive invoice numbers', () => {
  const result = inspectInvoiceRegistry({
    workspace: workspace([invoice(), invoice({ client: 'Northstar Duplicate' })]),
  })
  assert.equal(result.ready, false)
  assert.ok(codes(result.blockers).includes('invoice_id_duplicate'))
  assert.ok(codes(result.blockers).includes('invoice_number_duplicate'))
  assert.ok(codes(result.blockers).includes('client_id_conflicting_names'))
})

test('blocks malformed issued amounts, tax snapshots and currencies', () => {
  const result = inspectInvoiceRegistry({
    workspace: workspace([invoice({ amount: '1.001', subtotal: null, gstAmount: -1, currency: 'INR1' })]),
  })
  assert.equal(result.ready, false)
  assert.ok(codes(result.blockers).includes('invoice_amount_invalid'))
  assert.ok(codes(result.blockers).includes('issued_invoice_tax_snapshot_incomplete'))
  assert.ok(codes(result.blockers).includes('invoice_currency_invalid'))
})

test('blocks orphan allocations and invoice-number snapshot mismatches', () => {
  const result = inspectInvoiceRegistry({
    workspace: workspace(),
    payments: [payment()],
    allocations: [
      allocation({ invoice_id: 'missing-invoice' }),
      allocation({ invoice_number_snapshot: 'INV-OLD' }),
    ],
  })
  assert.equal(result.ready, false)
  assert.ok(codes(result.blockers).includes('allocation_invoice_missing'))
  assert.ok(codes(result.blockers).includes('allocation_invoice_number_mismatch'))
})

test('blocks payment allocation totals that differ from the immutable receipt amount', () => {
  const result = inspectInvoiceRegistry({
    workspace: workspace(),
    payments: [payment()],
    allocations: [allocation({ amount_minor: 107999 })],
  })
  assert.equal(result.ready, false)
  assert.ok(codes(result.blockers).includes('payment_allocation_total_mismatch'))
})

test('blocks cross-client and cross-currency allocation links', () => {
  const result = inspectInvoiceRegistry({
    workspace: workspace(),
    payments: [payment({ client_id: 'client-2', currency: 'USD' })],
    allocations: [allocation()],
  })
  assert.equal(result.ready, false)
  assert.ok(codes(result.blockers).includes('allocation_client_mismatch'))
  assert.ok(codes(result.blockers).includes('allocation_currency_mismatch'))
})

test('rejects malformed workspace and normalized row collections', () => {
  assert.equal(codes(inspectInvoiceRegistry({ workspace: {} }).blockers)[0], 'workspace_invoice_register_invalid')
  assert.equal(codes(inspectInvoiceRegistry({ workspace: workspace(), payments: null }).blockers)[0], 'normalized_payment_rows_invalid')
})

test('caps preflight input before unbounded processing', () => {
  const invoices = Array.from({ length: 10_001 }, (_, index) => invoice({ id: 'invoice-' + index, invoice: 'INV-' + index }))
  const result = inspectInvoiceRegistry({ workspace: workspace(invoices) })
  assert.equal(result.ready, false)
  assert.deepEqual(codes(result.blockers), ['registry_record_limit_exceeded'])
  assert.deepEqual(result.warnings, [])
})

test('preflight report never returns client names or invoice numbers', () => {
  const result = inspectInvoiceRegistry({
    workspace: workspace(),
    payments: [payment()],
    allocations: [allocation()],
  })
  const serialized = JSON.stringify(result)
  assert.equal(serialized.includes('Northstar'), false)
  assert.equal(serialized.includes('INV-001'), false)
})

test('read-only SQL preflight checks invoice and allocation cutover blockers', async () => {
  const sql = await readFile(new URL('../supabase/verification/invoice_registry_preflight.sql', import.meta.url), 'utf8')
  for (const token of [
    'workspace_invoice_register_invalid',
    'invoice_id_duplicate',
    'invoice_number_duplicate',
    'invoice_client_id_requires_manual_mapping',
    'allocation_invoice_missing',
    'allocation_invoice_number_mismatch',
    'allocation_client_mismatch',
    'allocation_currency_mismatch',
    'payment_allocation_total_mismatch',
    'invoice_registry_record_limit_exceeded',
    'payment_registry_record_limit_exceeded',
    'payment_allocation_registry_record_limit_exceeded',
  ]) assert.ok(sql.includes(token), token)
  assert.match(sql, /public\.workspace_stores/i)
  assert.match(sql, /public\.payment_allocations/i)
  assert.match(sql, /where invoice_register_valid is not true/i)
  assert.doesNotMatch(sql, /\b(insert\s+into|update\s+public|delete\s+from|alter\s+table|create\s+table|drop\s+table|truncate)\b/i)
})
