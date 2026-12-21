import assert from 'node:assert/strict'
import test from 'node:test'
import {
  COLLECTION_ELIGIBLE_INVOICE_STATUSES,
  isCollectionEligibleInvoice,
  selectableCollectionInvoices,
} from '../src/collectionEligibility.js'

const invoices = [
  { id: 'draft', invoice: 'INV-DRAFT', status: 'Draft' },
  { id: 'pending', invoice: 'INV-PENDING', status: 'Pending Approval' },
  { id: 'approved', invoice: 'INV-APPROVED', status: 'Approved' },
  { id: 'sent', invoice: 'INV-SENT', status: 'Sent' },
  { id: 'partial', invoice: 'INV-PARTIAL', status: 'Partially Paid' },
  { id: 'overdue', invoice: 'INV-OVERDUE', status: 'Overdue' },
  { id: 'paid', invoice: 'INV-PAID', status: 'Paid' },
  { id: 'credited', invoice: 'INV-CREDITED', status: 'Credited' },
]

test('new Collections receipts can select only issued and outstanding invoice statuses', () => {
  assert.deepEqual(COLLECTION_ELIGIBLE_INVOICE_STATUSES, ['Sent', 'Partially Paid', 'Overdue'])
  assert.deepEqual(selectableCollectionInvoices(invoices).map((item) => item.id), ['sent', 'partial', 'overdue'])
  assert.equal(isCollectionEligibleInvoice(invoices[0]), false)
  assert.equal(isCollectionEligibleInvoice(invoices[3]), true)
})

test('editing an existing receipt keeps its linked Paid invoice visible by ID', () => {
  const selected = selectableCollectionInvoices(invoices, { invoiceId: 'paid', invoice: 'INV-PAID' })
  assert.deepEqual(selected.map((item) => item.id), ['sent', 'partial', 'overdue', 'paid'])
})

test('legacy receipts without invoiceId retain their linked Paid invoice by invoice number', () => {
  const selected = selectableCollectionInvoices(invoices, { invoice: 'INV-PAID' })
  assert.ok(selected.some((item) => item.id === 'paid'))
})

test('editing a receipt never restores a Credited invoice or an unrelated Paid invoice', () => {
  const selected = selectableCollectionInvoices(invoices, { invoiceId: 'credited', invoice: 'INV-CREDITED' })
  assert.deepEqual(selected.map((item) => item.id), ['sent', 'partial', 'overdue'])
})

test('malformed invoice collections are safe', () => {
  assert.deepEqual(selectableCollectionInvoices(null), [])
  assert.deepEqual(selectableCollectionInvoices({}), [])
})
