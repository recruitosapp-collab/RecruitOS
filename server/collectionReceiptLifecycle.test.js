import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { applyCollectionAudit, validateCollectionReceipts } from './collectionReceiptLifecycle.js'
import { validateFinanceWorkspace } from './financeValidation.js'

const invoice = (overrides = {}) => ({
  id: 'invoice-1',
  invoice: 'INV-001',
  client: 'Northstar',
  clientId: 'client-1',
  amount: 1080,
  status: 'Sent',
  dueDate: '2026-12-15',
  adjustments: [],
  ...overrides,
})
const receipt = (overrides = {}) => ({
  id: 'receipt-1',
  invoiceId: 'invoice-1',
  invoice: 'INV-001',
  client: 'Northstar',
  clientId: 'client-1',
  dueDate: '2026-12-15',
  amount: 1080,
  received: 500,
  receivedDate: '2026-11-26',
  paymentReference: 'UPI-001',
  paymentMethod: 'UPI',
  followUpDate: '',
  followUpOwner: '',
  followUpNote: '',
  status: 'Partial',
  ...overrides,
})
const workspace = (invoices = [invoice()], collections = []) => ({
  workspaceData: { Invoices: invoices, Collections: collections, Agreements: [], Placements: [] },
})

test('accepts a new invoice-linked receipt and validates it through the finance workspace guard', () => {
  const next = workspace([invoice()], [receipt()])
  assert.equal(validateCollectionReceipts({ collections: next.workspaceData.Collections, invoices: next.workspaceData.Invoices }), '')
  assert.equal(validateFinanceWorkspace(next), '')
})

test('requires positive receipt amounts with no more than two decimal places', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ received: 0 })])), /positive/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ received: 1.234 })])), /two decimal/)
})

test('rejects a one-paisa overpayment rather than rounding it into the invoice balance', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ received: 1080.01 })])), /exceeds the adjusted invoice total|Receipts exceed the remaining gross value/)
})

test('requires a valid payment date, supported method and reference for traceable methods', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ receivedDate: '2026-02-30' })])), /valid calendar date/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ paymentMethod: 'Crypto' })])), /supported payment method/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ paymentReference: '' })])), /require a payment reference/)
  assert.equal(validateFinanceWorkspace(workspace([invoice()], [receipt({ paymentMethod: 'Cash', paymentReference: '' })])), '')
})

test('requires matching invoice ID, invoice number, client and adjusted invoice total', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ invoice: 'INV-OTHER' })])), /invoice number does not match/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ client: 'Different Client' })])), /client does not match/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ amount: 999 })])), /adjusted invoice total/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ invoiceId: 'missing' })])), /existing invoice/)
})

test('rejects duplicate receipt IDs and duplicate payment references on one invoice', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt(), receipt({ received: 100, id: 'receipt-2', paymentReference: 'UPI-002' })])), /record IDs must be unique/)
  const duplicateRef = [receipt(), receipt({ id: 'receipt-2', received: 100 })]
  assert.match(validateFinanceWorkspace(workspace([invoice()], duplicateRef)), /payment reference is already recorded/)
})

test('prevents edits to recorded payment details but permits follow-up updates', () => {
  const previous = workspace([invoice()], [receipt()])
  const changedAmount = workspace([invoice()], [receipt({ received: 700 })])
  assert.match(validateFinanceWorkspace(changedAmount, previous), /cannot be edited/)
  const previousEvidence = workspace([invoice()], [receipt({ receiptDocumentId: 'private-receipt-1' })])
  const changedEvidence = workspace([invoice()], [receipt({ receiptDocumentId: 'private-receipt-2' })])
  assert.match(validateFinanceWorkspace(changedEvidence, previousEvidence), /receiptDocumentId.*cannot be edited/)
  const followUp = workspace([invoice()], [receipt({ followUpDate: '2026-11-30', followUpOwner: 'Finance', followUpNote: 'Client promised transfer' })])
  assert.equal(validateFinanceWorkspace(followUp, previous), '')
})

test('requires valid follow-up dates and bounds owner and note lengths', () => {
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ followUpDate: '2026-13-01' })])), /follow-up date/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ followUpOwner: 'x'.repeat(121) })])), /owner cannot exceed/)
  assert.match(validateFinanceWorkspace(workspace([invoice()], [receipt({ followUpNote: 'x'.repeat(1001) })])), /note cannot exceed/)
})

test('prevents receipt deletion and requires a meaningful reason to void', () => {
  const previous = workspace([invoice()], [receipt()])
  assert.match(validateFinanceWorkspace(workspace([invoice()], []), previous), /cannot be deleted/)
  const invalidVoid = workspace([invoice()], [receipt({ voidReason: 'bad' })])
  assert.match(validateFinanceWorkspace(invalidVoid, previous), /8–500 characters/)
  const validVoid = workspace([invoice()], [receipt({ voidReason: 'Duplicate bank transfer entry' })])
  assert.equal(validateFinanceWorkspace(validVoid, previous), '')
})

test('includes legacy invoice-number-only receipts in overpayment and status reconciliation', () => {
  const legacyReceipt = receipt({ invoiceId: undefined, received: 950 })
  const previous = workspace([invoice()], [legacyReceipt])
  const reduced = invoice({ adjustments: [{ id: 'credit-legacy', number: 'CN-LEGACY', kind: 'Credit', status: 'Issued', amount: 180, reason: 'Approved billing correction' }] })
  assert.match(validateFinanceWorkspace(workspace([reduced], [legacyReceipt]), previous), /Receipts exceed the remaining gross value/)

  const nextInvoice = invoice({ dueDate: '2026-12-20' })
  const audited = applyCollectionAudit(workspace([nextInvoice], [legacyReceipt]), workspace([invoice()], [legacyReceipt]), { id: 'finance-user' }, '2026-11-26T15:30:00.000Z')
  assert.equal(audited.workspaceData.Invoices[0].status, 'Partially Paid')
  assert.equal(audited.workspaceData.Collections[0].status, 'Partial')
})

test('refreshes active receipt invoice snapshots when the invoice due date or gross changes', () => {
  const previous = workspace([invoice()], [receipt()])
  const revised = invoice({ dueDate: '2026-12-20', adjustments: [{ id: 'debit-1', number: 'DN-1', kind: 'Debit', status: 'Issued', amount: 120, reason: 'Approved additional charge' }] })
  const next = workspace([revised], [receipt()])
  const audited = applyCollectionAudit(next, previous, { id: 'finance-user' }, '2026-11-26T15:00:00.000Z')
  assert.equal(audited.workspaceData.Collections[0].amount, 1200)
  assert.equal(audited.workspaceData.Collections[0].dueDate, '2026-12-20')
})

test('rejects an invoice adjustment that would leave existing active receipts overpaid', () => {
  const previous = workspace([invoice()], [receipt({ received: 700 }), receipt({ id: 'receipt-2', received: 300, paymentReference: 'UPI-002' })])
  const reduced = invoice({ adjustments: [{ id: 'credit-1', number: 'CN-1', kind: 'Credit', status: 'Issued', amount: 180, reason: 'Agreed billing correction' }] })
  const next = workspace([reduced], previous.workspaceData.Collections)
  assert.match(validateFinanceWorkspace(next, previous), /Receipts exceed the remaining gross value/)
})

test('voided receipts no longer count toward invoice overpayment and cannot be reactivated', () => {
  const base = invoice()
  const previous = workspace([base], [receipt({ received: 700 }), receipt({ id: 'receipt-2', received: 380, paymentReference: 'UPI-002' })])
  const voidOne = workspace([base], [
    receipt({ received: 700, voidReason: 'Duplicate bank transfer entry' }),
    receipt({ id: 'receipt-2', received: 380, paymentReference: 'UPI-002' }),
    receipt({ id: 'receipt-3', received: 300, paymentReference: 'UPI-003' }),
  ])
  assert.equal(validateFinanceWorkspace(voidOne, previous), '')
  const alreadyVoided = workspace([base], [receipt({ received: 700, voidedAt: '2026-11-26T12:00:00.000Z', voidedBy: 'finance-1', voidReason: 'Duplicate bank transfer entry' })])
  const attemptedEdit = workspace([base], [receipt({ received: 700, voidedAt: '2026-11-26T12:00:00.000Z', voidedBy: 'finance-1', voidReason: 'Duplicate bank transfer entry', followUpNote: 'change' })])
  assert.match(validateFinanceWorkspace(attemptedEdit, alreadyVoided), /Voided payment receipts are immutable/)
})

test('allows a corrected receipt to reuse the reference from a receipt voided in the same save', () => {
  const base = invoice()
  const previous = workspace([base], [receipt({ received: 500 })])
  const corrected = workspace([base], [
    receipt({ received: 500, voidReason: 'Duplicate entry, correcting receipt details' }),
    receipt({ id: 'receipt-2', received: 500, paymentReference: 'UPI-001' }),
  ])
  assert.equal(validateFinanceWorkspace(corrected, previous), '')
})

test('server audit stamps creator and ignores forged client history and void metadata', () => {
  const forged = receipt({
    createdAt: '1900-01-01T00:00:00.000Z',
    createdBy: 'attacker',
    updatedAt: '1900-01-01T00:00:00.000Z',
    updatedBy: 'attacker',
    voidedAt: '1900-01-01T00:00:00.000Z',
    voidedBy: 'attacker',
    history: [{ by: 'attacker', action: 'forged' }],
  })
  const audited = applyCollectionAudit(workspace([invoice()], [forged]), workspace([invoice()], []), { id: 'finance-user' }, '2026-11-26T12:00:00.000Z')
  const saved = audited.workspaceData.Collections[0]
  assert.equal(saved.createdAt, '2026-11-26T12:00:00.000Z')
  assert.equal(saved.createdBy, 'finance-user')
  assert.equal(saved.updatedBy, 'finance-user')
  assert.equal(saved.voidedAt, '')
  assert.equal(saved.voidedBy, '')
  assert.deepEqual(saved.history, [{ at: '2026-11-26T12:00:00.000Z', by: 'finance-user', action: 'recorded', changes: ['payment recorded'] }])
})

test('server audit preserves history on follow-up edits and records the authenticated actor', () => {
  const previous = workspace([invoice()], [receipt({
    createdAt: '2026-11-20T10:00:00.000Z',
    createdBy: 'owner-1',
    history: [{ at: '2026-11-20T10:00:00.000Z', by: 'owner-1', action: 'recorded' }],
  })])
  const next = workspace([invoice()], [receipt({ followUpNote: 'Promised payment tomorrow', history: [{ by: 'attacker' }] })])
  const audited = applyCollectionAudit(next, previous, { id: 'finance-user' }, '2026-11-26T13:00:00.000Z')
  const saved = audited.workspaceData.Collections[0]
  assert.equal(saved.createdAt, '2026-11-20T10:00:00.000Z')
  assert.equal(saved.createdBy, 'owner-1')
  assert.equal(saved.history.length, 2)
  assert.equal(saved.history[1].by, 'finance-user')
  assert.deepEqual(saved.history[1].changes, ['followUpNote'])
})

test('voiding stamps server actor and timestamp and reconciles invoice and receipt status', () => {
  const previous = workspace([invoice({ status: 'Partially Paid' })], [receipt()])
  const next = workspace([invoice({ status: 'Partially Paid' })], [receipt({ voidReason: 'Duplicate bank transfer entry', status: 'Voided' })])
  const audited = applyCollectionAudit(next, previous, { id: 'finance-user' }, '2026-11-26T14:00:00.000Z')
  const saved = audited.workspaceData.Collections[0]
  assert.equal(saved.status, 'Voided')
  assert.equal(saved.voidedAt, '2026-11-26T14:00:00.000Z')
  assert.equal(saved.voidedBy, 'finance-user')
  assert.equal(saved.history.at(-1).action, 'voided')
  assert.equal(audited.workspaceData.Invoices[0].status, 'Sent')
})

const splitPayment = (overrides = {}) => receipt({
  id: 'payment-split-1',
  invoice: 'Multiple invoices (2)',
  invoiceId: '',
  amount: 500,
  received: 500,
  allocations: [
    { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 300 },
    { invoiceId: 'invoice-2', invoice: 'INV-002', amount: 200 },
  ],
  ...overrides,
})
const secondInvoice = (overrides = {}) => invoice({
  id: 'invoice-2',
  invoice: 'INV-002',
  amount: 700,
  dueDate: '2026-12-20',
  ...overrides,
})
const splitWorkspace = (invoices = [invoice(), secondInvoice()], collections = []) => ({
  workspaceData: { Invoices: invoices, Collections: collections, Agreements: [], Placements: [] },
})

test('accepts one payment allocated across multiple invoices for the same client and reconciles each balance', () => {
  const invoices = [invoice({ amount: 300 }), secondInvoice()]
  const next = splitWorkspace(invoices, [splitPayment()])
  assert.equal(validateFinanceWorkspace(next), '')
  const audited = applyCollectionAudit(next, splitWorkspace(invoices, []), { id: 'finance-user' }, '2026-11-26T16:00:00.000Z')
  assert.equal(audited.workspaceData.Invoices.find((item) => item.id === 'invoice-1').status, 'Paid')
  assert.equal(audited.workspaceData.Invoices.find((item) => item.id === 'invoice-2').status, 'Partially Paid')
  assert.equal(audited.workspaceData.Collections[0].status, 'Partial')
  assert.equal(audited.workspaceData.Collections[0].createdBy, 'finance-user')
})

test('rejects allocation totals that differ from the payment amount and duplicate invoice allocations', () => {
  assert.match(validateFinanceWorkspace(splitWorkspace(undefined, [splitPayment({ allocations: [
    { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 300 },
    { invoiceId: 'invoice-2', invoice: 'INV-002', amount: 199 },
  ] })])), /exactly equal the payment amount/)
  assert.match(validateFinanceWorkspace(splitWorkspace(undefined, [splitPayment({ allocations: [
    { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 250 },
    { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 250 },
  ] })])), /each invoice only once/)
})

test('rejects split payments across clients or currencies', () => {
  const otherClient = secondInvoice({ client: 'Different Client', clientId: 'client-2' })
  assert.match(validateFinanceWorkspace(splitWorkspace([invoice(), otherClient], [splitPayment()])), /same client/)
  const otherCurrency = secondInvoice({ currency: 'USD' })
  assert.match(validateFinanceWorkspace(splitWorkspace([invoice(), otherCurrency], [splitPayment()])), /cannot mix invoice currencies/)
})

test('rejects different client IDs even when two invoices share the same display name', () => {
  const second = secondInvoice({ clientId: 'client-2', client: 'Northstar' })
  assert.match(validateFinanceWorkspace(splitWorkspace([invoice(), second], [splitPayment()])), /same client/)
})

test('rejects a payment reference already used on another invoice for the same client', () => {
  const invoices = [invoice(), secondInvoice()]
  const previousReceipt = receipt({ received: 100 })
  const newPayment = splitPayment({
    amount: 100,
    received: 100,
    allocations: [{ invoiceId: 'invoice-2', invoice: 'INV-002', amount: 100 }],
  })
  assert.match(validateFinanceWorkspace(splitWorkspace(invoices, [previousReceipt, newPayment])), /already recorded for the selected client/)
})

test('does not round a one-paisa allocation mismatch into a valid payment', () => {
  const payment = splitPayment({
    amount: 500,
    received: 500,
    allocations: [
      { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 300 },
      { invoiceId: 'invoice-2', invoice: 'INV-002', amount: 199.99 },
    ],
  })
  assert.match(validateFinanceWorkspace(splitWorkspace(undefined, [payment])), /exactly equal the payment amount/)
})

test('prevents split allocations from overpaying an invoice after existing legacy receipts', () => {
  const invoices = [invoice(), secondInvoice()]
  const legacy = receipt({ received: 900 })
  const split = splitPayment({
    amount: 250,
    received: 250,
    allocations: [
      { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 180.01 },
      { invoiceId: 'invoice-2', invoice: 'INV-002', amount: 69.99 },
    ],
  })
  assert.match(validateFinanceWorkspace(splitWorkspace(invoices, [legacy, split])), /Receipts exceed the remaining gross value on invoice INV-001/)
})

test('locks allocation details after recording and prevents deleting invoices referenced by a split payment', () => {
  const invoices = [invoice(), secondInvoice()]
  const previous = splitWorkspace(invoices, [splitPayment()])
  const changed = splitWorkspace(invoices, [splitPayment({
    amount: 510,
    received: 510,
    allocations: [
      { invoiceId: 'invoice-1', invoice: 'INV-001', amount: 310 },
      { invoiceId: 'invoice-2', invoice: 'INV-002', amount: 200 },
    ],
  })])
  assert.match(validateFinanceWorkspace(changed, previous), /cannot be edited/)
  assert.match(validateFinanceWorkspace(splitWorkspace([invoice()], previous.workspaceData.Collections), previous), /cannot be removed while payment receipt history exists/)
})

test('voiding a split payment reverses every linked invoice balance with server audit attribution', () => {
  const invoices = [invoice({ amount: 300, status: 'Paid' }), secondInvoice({ status: 'Partially Paid' })]
  const previous = splitWorkspace(invoices, [splitPayment({ status: 'Partial' })])
  const next = splitWorkspace(invoices, [splitPayment({ status: 'Voided', voidReason: 'Duplicate bank transfer recorded in error' })])
  assert.equal(validateFinanceWorkspace(next, previous), '')
  const audited = applyCollectionAudit(next, previous, { id: 'finance-user' }, '2026-11-26T17:00:00.000Z')
  assert.equal(audited.workspaceData.Invoices.find((item) => item.id === 'invoice-1').status, 'Sent')
  assert.equal(audited.workspaceData.Invoices.find((item) => item.id === 'invoice-2').status, 'Sent')
  assert.equal(audited.workspaceData.Collections[0].status, 'Voided')
  assert.equal(audited.workspaceData.Collections[0].voidedBy, 'finance-user')
})

test('workspace API applies collection audit after validation and before persistence', async () => {
  const source = await readFile(join(process.cwd(), 'server/index.js'), 'utf8')
  assert.match(source, /applyCollectionAudit/)
  const start = source.indexOf("if (url.pathname === '/api/workspace' && request.method === 'PUT')")
  assert.ok(start >= 0)
  const route = source.slice(start, start + 8000)
  assert.ok(route.indexOf('validateFinanceWorkspace') < route.indexOf('applyCollectionAudit'))
  assert.ok(route.indexOf('applyCollectionAudit') < route.indexOf('writeStore(workspaceFile'))
})
