import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateFinanceWorkspace } from './financeValidation.js'

const invoice = (overrides = {}) => ({
  id: 'invoice-1', invoice: 'INV-001', client: 'Northstar', amount: 1080, status: 'Sent',
  candidateIds: ['candidate-1'], lineItems: [{ candidateId: 'candidate-1', amount: 1000 }],
  subtotal: 1000, taxRate: 18, gstAmount: 180, tdsRate: 10, tdsAmount: 100,
  adjustments: [], ...overrides,
})
const workspace = (invoices = [], collections = []) => ({ workspaceData: { Invoices: invoices, Collections: collections } })

test('accepts invoice totals that reconcile with candidate lines and entered rates', () => {
  assert.equal(validateFinanceWorkspace(workspace([invoice()])), '')
})

test('rejects invoice tax totals that do not reconcile', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice({ amount: 1050 })])), /do not reconcile/)
})

test('rejects duplicate invoice numbers and invalid rates', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice(), invoice({ id: 'invoice-2' })])), /already in use/)
  assert.match(validateFinanceWorkspace(workspace([invoice({ taxRate: 101 })])), /invalid GST percentage/)
})

test('rejects duplicate or mismatched candidate fee lines', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice({ lineItems: [{ candidateId: 'candidate-1', amount: 500 }, { candidateId: 'candidate-1', amount: 500 }] })])), /duplicate candidate/)
  assert.match(validateFinanceWorkspace(workspace([invoice({ lineItems: [{ candidateId: 'candidate-1', amount: 900 }] })])), /subtotal does not match/)
})

test('rejects issued credit notes beyond the invoice value', () => {
  const adjustments = [{ id: 'credit-1', number: 'CN-1', kind: 'Credit', status: 'Issued', amount: 1100, reason: 'Overcharge' }]
  assert.match(validateFinanceWorkspace(workspace([invoice({ adjustments })])), /exceed the available value/)
})

test('permits partial receipts but rejects collection overpayment', () => {
  const base = invoice()
  const previous = workspace([base], [])
  const partial = [{ id: 'receipt-1', invoiceId: base.id, invoice: base.invoice, received: 500 }]
  const overpaid = [{ id: 'receipt-1', invoiceId: base.id, invoice: base.invoice, received: 1100 }]
  assert.equal(validateFinanceWorkspace(workspace([base], partial), previous), '')
  assert.match(validateFinanceWorkspace(workspace([base], overpaid), previous), /Receipts exceed/)
})


test('rejects new collection receipts for draft and other non-issued invoices', () => {
  for (const status of ['Draft', 'Pending Approval', 'Approved', 'Paid', 'Credited']) {
    const base = invoice({ status })
    const previous = workspace([base], [])
    const receipt = [{ id: 'receipt-new', invoiceId: base.id, invoice: base.invoice, received: 100 }]
    assert.match(validateFinanceWorkspace(workspace([base], receipt), previous), /Only issued invoices/)
  }
})

test('accepts collection receipts only for issued invoice statuses', () => {
  for (const status of ['Sent', 'Partially Paid', 'Overdue']) {
    const base = invoice({ status })
    const previous = workspace([base], [])
    const receipt = [{ id: 'receipt-new', invoiceId: base.id, invoice: base.invoice, received: 100 }]
    assert.equal(validateFinanceWorkspace(workspace([base], receipt), previous), '')
  }
})

test('allows editing an existing receipt after its invoice becomes Paid but rejects a new receipt', () => {
  const base = invoice({ status: 'Paid' })
  const existing = { id: 'receipt-existing', invoiceId: base.id, invoice: base.invoice, received: 500, paymentReference: 'old-reference' }
  const previous = workspace([base], [existing])
  const edited = { ...existing, paymentReference: 'corrected-reference' }
  assert.equal(validateFinanceWorkspace(workspace([base], [edited]), previous), '')
  const added = { id: 'receipt-new', invoiceId: base.id, invoice: base.invoice, received: 100 }
  assert.match(validateFinanceWorkspace(workspace([base], [existing, added]), previous), /Only issued invoices/)
})
