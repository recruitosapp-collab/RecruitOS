import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateFinanceWorkspace } from './financeValidation.js'
import { buildInvoiceAdjustmentTaxSnapshot, invoiceGrossAmount } from '../shared/invoiceAdjustmentTax.js'
import { invoiceAdjustedTotal } from '../src/invoiceTotals.js'

const invoice = (overrides = {}) => ({
  id: 'invoice-1', invoice: 'INV-001', client: 'Northstar', amount: 1080, status: 'Sent',
  candidateIds: ['candidate-1'], lineItems: [{ candidateId: 'candidate-1', amount: 1000 }],
  subtotal: 1000, taxRate: 18, gstAmount: 180, tdsRate: 10, tdsAmount: 100,
  adjustments: [], ...overrides,
})
const workspace = (invoices = [], collections = []) => ({ candidates: [{ id: 'candidate-1', name: 'Candidate One' }], workspaceData: { Invoices: invoices, Collections: collections, Agreements: [], Placements: [{ id: 'placement-1', candidateId: 'candidate-1', candidate: 'Candidate One', client: 'Northstar', status: 'Joined', offerAmount: 10000 }] } })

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


const issued = (overrides = {}) => invoice({
  issued: '2026-11-20',
  dueDate: '2026-12-20',
  clientId: 'client-1',
  clientAddress: '10 Finance Road',
  clientGstin: '27ABCDE1234F1Z5',
  currency: 'INR',
  ...overrides,
})

test('keeps issued invoice commercial, tax, client and billing snapshots immutable', () => {
  const previous = workspace([issued()])
  const changedInvoice = issued({
    subtotal: 1100,
    gstAmount: 198,
    tdsAmount: 110,
    amount: 1188,
    lineItems: [{ candidateId: 'candidate-1', amount: 1100 }],
  })
  assert.match(validateFinanceWorkspace(workspace([changedInvoice]), previous), /immutable lineItems details/)
  assert.match(validateFinanceWorkspace(workspace([issued({ dueDate: '2026-12-31' })]), previous), /immutable dueDate details/)
  assert.match(validateFinanceWorkspace(workspace([issued({ clientId: 'client-2' })]), previous), /immutable clientId details/)
  assert.match(validateFinanceWorkspace(workspace([issued({ invoice: 'INV-002' })]), previous), /immutable invoice details/)
})

test('allows payment-derived status reconciliation without changing issued invoice facts', () => {
  const previous = workspace([issued()])
  assert.equal(validateFinanceWorkspace(workspace([issued({ status: 'Overdue' })]), previous), '')
})

test('prevents an issued invoice from returning to a draft or approval state', () => {
  const previous = workspace([issued()])
  assert.match(validateFinanceWorkspace(workspace([issued({ status: 'Approved' })]), previous), /cannot return to a draft or approval state/)
})

test('preserves append-only credit/debit note facts and forward-only approvals', () => {
  const draft = { id: 'note-1', number: 'CN-2026-0001', kind: 'Credit', amount: 100, date: '2026-11-21', reason: 'Approved fee correction', status: 'Draft', createdAt: '2026-11-21T10:00:00.000Z', createdBy: 'user-1', history: [{ status: 'Draft', at: '2026-11-21T10:00:00.000Z', by: 'user-1' }] }
  const previous = workspace([issued({ adjustments: [draft] })])
  const pending = { ...draft, status: 'Pending Approval' }
  assert.equal(validateFinanceWorkspace(workspace([issued({ adjustments: [pending] })]), previous), '')
  const mutated = { ...draft, amount: 90 }
  assert.match(validateFinanceWorkspace(workspace([issued({ adjustments: [mutated] })]), previous), /adjustment amount is immutable/)
  assert.match(validateFinanceWorkspace(workspace([issued({ adjustments: [] })]), previous), /history cannot be removed/)
})

test('requires adjustment status transitions to follow the approval order', () => {
  const draft = { id: 'note-2', number: 'DN-2026-0001', kind: 'Debit', amount: 50, date: '2026-11-21', reason: 'Approved tax correction', status: 'Draft' }
  const previous = workspace([issued({ adjustments: [draft] })])
  const forged = { ...draft, status: 'Issued', issuedAt: '2026-11-21T12:00:00.000Z' }
  assert.match(validateFinanceWorkspace(workspace([issued({ adjustments: [forged] })]), previous), /must advance through Draft/)
})

test('prevents deletion of issued or payment-referenced invoices', () => {
  const issuedWorkspace = workspace([issued()])
  assert.match(validateFinanceWorkspace(workspace([]), issuedWorkspace), /cannot be deleted after issue/)
  const draft = invoice({ status: 'Draft' })
  const referenced = workspace([draft], [{ id: 'receipt-2', invoiceId: draft.id, invoice: draft.invoice, received: 10 }])
  assert.match(validateFinanceWorkspace(workspace([]), referenced), /cannot be deleted after issue or financial reference/)
})

test('allows removal of an unissued invoice with no financial references', () => {
  const previous = workspace([invoice({ status: 'Draft' })])
  assert.equal(validateFinanceWorkspace(workspace([]), previous), '')
})

test('server stamps invoice and credit/debit note audit metadata', async () => {
  const { applyInvoiceAudit } = await import('./financeValidation.js')
  const next = workspace([issued({ status: 'Draft', issued: '', adjustments: [{ id: 'note-3', number: 'CN-3', kind: 'Credit', amount: 10, date: '2026-11-21', reason: 'Approved adjustment', status: 'Draft', createdAt: 'forged', createdBy: 'browser', history: [{ status: 'Forged', by: 'browser' }] }] })])
  const audited = applyInvoiceAudit(next, null, { id: 'owner-1' }, { at: '2026-11-21T12:00:00.000Z', createId: () => 'uuid-1' })
  const saved = audited.workspaceData.Invoices[0]
  assert.equal(saved.createdBy, 'owner-1')
  assert.equal(saved.createdAt, '2026-11-21T12:00:00.000Z')
  assert.equal(saved.adjustments[0].createdBy, 'owner-1')
  assert.equal(saved.adjustments[0].createdAt, '2026-11-21T12:00:00.000Z')
  assert.deepEqual(saved.adjustments[0].history, [{ status: 'Draft', at: '2026-11-21T12:00:00.000Z', by: 'owner-1' }])
})


test('new credit/debit notes must start in Draft and use the approval sequence', () => {
  const fresh = invoice({ status: 'Draft', adjustments: [{ id: 'note-new', number: 'CN-NEW', kind: 'Credit', amount: 10, date: '2026-11-21', reason: 'Approved correction', status: 'Issued' }] })
  assert.match(validateFinanceWorkspace(workspace([fresh])), /must start in Draft/)
  const previous = workspace([invoice({ status: 'Draft', adjustments: [{ id: 'note-new', number: 'CN-NEW', kind: 'Credit', amount: 10, date: '2026-11-21', reason: 'Approved correction', status: 'Draft' }] })])
  const skipped = invoice({ status: 'Draft', adjustments: [{ id: 'note-new', number: 'CN-NEW', kind: 'Credit', amount: 10, date: '2026-11-21', reason: 'Approved correction', status: 'Issued' }] })
  assert.match(validateFinanceWorkspace(workspace([skipped]), previous), /must advance through Draft/)
})

test('server owns adjustment issue timestamps and history on status transitions', async () => {
  const { applyInvoiceAudit } = await import('./financeValidation.js')
  const before = { id: 'note-4', number: 'CN-4', kind: 'Credit', amount: 10, date: '2026-11-21', reason: 'Approved adjustment', status: 'Approved', createdAt: '2026-11-21T10:00:00.000Z', createdBy: 'owner-1', history: [{ status: 'Draft', at: '2026-11-21T09:00:00.000Z', by: 'owner-1' }, { status: 'Pending Approval', at: '2026-11-21T09:30:00.000Z', by: 'manager-1' }, { status: 'Approved', at: '2026-11-21T10:00:00.000Z', by: 'owner-1' }] }
  const previous = workspace([issued({ adjustments: [before] })])
  const next = workspace([issued({ adjustments: [{ ...before, status: 'Issued', issuedAt: 'forged', issuedBy: 'browser', history: [{ status: 'forged' }] }] })])
  const audited = applyInvoiceAudit(next, previous, { id: 'finance-1' }, { at: '2026-11-21T12:00:00.000Z', createId: () => 'unused' })
  const saved = audited.workspaceData.Invoices[0].adjustments[0]
  assert.equal(saved.issuedAt, '2026-11-21T12:00:00.000Z')
  assert.equal(saved.issuedBy, 'finance-1')
  assert.equal(saved.history.length, 4)
  assert.equal(saved.history[3].status, 'Issued')
  assert.equal(saved.history[3].by, 'finance-1')
})


test('requires a meaningful reason for every credit or debit note', () => {
  const shortReason = invoice({ adjustments: [{ id: 'note-short', number: 'CN-SHORT', kind: 'Credit', amount: 10, date: '2026-11-21', reason: 'fix', status: 'Draft' }] })
  assert.match(validateFinanceWorkspace(workspace([shortReason])), /reason must contain 8–500 characters/)
})


test('reconciles gross credit-note value separately from net receivable after TDS', () => {
  const base = issued()
  const tax = buildInvoiceAdjustmentTaxSnapshot(1100, base)
  assert.deepEqual(tax, {
    amount: 1100,
    taxableAmount: 932.2,
    gstAmount: 167.8,
    tdsAmount: 93.22,
    netAmount: 1006.78,
    taxRate: 18,
    tdsRate: 10,
    taxBasis: 'invoice-rate-proportional-v1',
  })
  const note = { id: 'credit-tax-1', number: 'CN-TAX-1', kind: 'Credit', date: '2026-11-21', reason: 'Agreed fee correction', status: 'Draft', ...tax }
  const before = workspace([base])
  const draft = workspace([issued({ adjustments: [note] })])
  assert.equal(validateFinanceWorkspace(draft, before), '')

  const pendingNote = { ...note, status: 'Pending Approval' }
  const pending = workspace([issued({ adjustments: [pendingNote] })])
  assert.equal(validateFinanceWorkspace(pending, draft), '')

  const approvedNote = { ...pendingNote, status: 'Approved' }
  const approved = workspace([issued({ adjustments: [approvedNote] })])
  assert.equal(validateFinanceWorkspace(approved, pending), '')

  const issuedNote = { ...approvedNote, status: 'Issued' }
  const issuedWorkspace = workspace([issued({ adjustments: [issuedNote] })])
  assert.equal(validateFinanceWorkspace(issuedWorkspace, approved), '')
  assert.equal(invoiceAdjustedTotal(issuedWorkspace.workspaceData.Invoices[0]), 73.22)
  assert.equal(invoiceGrossAmount(issuedWorkspace.workspaceData.Invoices[0]), 1180)
})

test('allows a full gross credit note up to the original gross invoice value', () => {
  const base = issued()
  const tax = buildInvoiceAdjustmentTaxSnapshot(1180, base)
  const note = { id: 'credit-tax-full', number: 'CN-TAX-FULL', kind: 'Credit', date: '2026-11-21', reason: 'Full invoice cancellation', status: 'Issued', ...tax }
  const previous = workspace([issued({ adjustments: [{ ...note, status: 'Approved' }] })])
  const next = workspace([issued({ adjustments: [note] })])
  assert.equal(validateFinanceWorkspace(next, previous), '')
  assert.equal(invoiceAdjustedTotal(next.workspaceData.Invoices[0]), 0)
})

test('rejects a credit note whose gross and net tax snapshot does not reconcile', () => {
  const base = issued()
  const tax = buildInvoiceAdjustmentTaxSnapshot(100, base)
  const invalid = { id: 'credit-tax-invalid', number: 'CN-TAX-INVALID', kind: 'Credit', date: '2026-11-21', reason: 'Incorrect tax allocation', status: 'Draft', ...tax, gstAmount: 5 }
  assert.match(validateFinanceWorkspace(workspace([issued({ adjustments: [invalid] })])), /inconsistent credit\/debit note tax snapshot/)
})

test('preserves legacy credit-note balance semantics when no tax snapshot exists', () => {
  const legacy = { id: 'credit-legacy', number: 'CN-LEGACY', kind: 'Credit', date: '2026-11-21', reason: 'Legacy adjustment', status: 'Issued', amount: 100 }
  const item = issued({ adjustments: [legacy] })
  assert.equal(invoiceAdjustedTotal(item), 980)
  assert.equal(invoiceGrossAmount(item), 1180)
})


test('rejects adjustment amounts with precision beyond paise', () => {
  const base = issued()
  const tax = buildInvoiceAdjustmentTaxSnapshot(100, base)
  const invalid = { id: 'credit-sub-paise', number: 'CN-SUB-PAISE', kind: 'Credit', date: '2026-11-21', reason: 'Precision validation', status: 'Draft', ...tax, amount: 100.001 }
  assert.match(validateFinanceWorkspace(workspace([issued({ adjustments: [invalid] })])), /inconsistent credit\/debit note tax snapshot/)
})


test('requires complete invoice tax totals when GST or TDS rates are non-zero', () => {
  const incomplete = invoice({ subtotal: undefined, gstAmount: undefined, tdsAmount: undefined })
  assert.match(validateFinanceWorkspace(workspace([incomplete])), /incomplete tax totals/)
})
