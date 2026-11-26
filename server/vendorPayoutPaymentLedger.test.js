import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyVendorPayoutAudit, validateVendorPayouts } from './vendorPayoutLifecycle.js'

const owner = { id: 'owner-1', name: 'Agency Owner', isOwner: true }
const editor = { id: 'editor-1', name: 'Finance Executive', isOwner: false }
const invoice = {
  id: 'vendor-invoice-1',
  type: 'Invoice',
  relatedRecordType: 'Vendors',
  relatedRecordId: 'vendor-1',
  vendorId: 'vendor-1',
  reference: 'AP-2026-001',
  amount: 1180,
  title: 'Apex invoice',
}
const documents = [invoice]
const vendor = (payouts = []) => ({
  id: 'vendor-1',
  name: 'Apex Talent Partners',
  status: 'Active',
  commissionRate: 10,
  pan: 'ABCDE1234F',
  gstin: '27ABCDE1234F1Z5',
  payouts,
})
const placement = {
  id: 'placement-1',
  status: 'Joined',
  vendorId: 'vendor-1',
  candidateId: 'candidate-1',
  candidate: 'Asha Rao',
  client: 'Northstar',
  role: 'Account Executive',
  fee: 10000,
}
const draftPayout = (overrides = {}) => ({
  id: 'payout-1',
  payoutNumber: 'VPO-2026-0001',
  placementId: 'placement-1',
  amount: 1000,
  dueDate: '2026-12-10',
  vendorInvoiceId: 'vendor-invoice-1',
  vendorInvoice: 'AP-2026-001',
  gstRate: 18,
  tdsRate: 10,
  tdsSection: '194C',
  note: '',
  status: 'Draft',
  history: [],
  ...overrides,
})
const workspace = (payouts = [draftPayout()]) => ({
  clients: [],
  requirements: [],
  candidates: [],
  interviews: [],
  workspaceData: { Vendors: [vendor(payouts)], Placements: [placement] },
})
const payoutFrom = (value) => value.workspaceData.Vendors[0].payouts[0]
const withPayout = (value, payout) => ({
  ...value,
  workspaceData: {
    ...value.workspaceData,
    Vendors: value.workspaceData.Vendors.map((item) => item.id === 'vendor-1'
      ? { ...item, payouts: item.payouts.map((row) => row.id === payout.id ? payout : row) }
      : item),
  },
})
const clone = (value) => structuredClone(value)
const at = (minute) => `2026-11-26T09:${String(minute).padStart(2, '0')}:00.000Z`

function createSavedDraft() {
  const input = workspace()
  assert.equal(validateVendorPayouts(input, null, documents, owner), '')
  return applyVendorPayoutAudit(input, null, documents, owner, at(0))
}

function moveStatus(previous, status, actor = owner, minute = 1) {
  const next = clone(previous)
  const payout = payoutFrom(next)
  payout.status = status
  payout.history = [...(payout.history || []), { status, at: at(minute), by: actor.name }]
  assert.equal(validateVendorPayouts(next, previous, documents, actor), '')
  return applyVendorPayoutAudit(next, previous, documents, actor, at(minute))
}

function approvedPayout() {
  const draft = createSavedDraft()
  const submitted = moveStatus(draft, 'Pending Approval', editor, 1)
  return moveStatus(submitted, 'Approved', owner, 2)
}

function addPayment(previous, payment, status, actor = owner, minute = 3, includeClientHistory = true) {
  const next = clone(previous)
  const payout = payoutFrom(next)
  payout.payments = [...(payout.payments || []), payment]
  payout.status = status
  payout.history = includeClientHistory
    ? [...(payout.history || []), { status, at: at(minute), by: actor.name }]
    : [{ status, at: at(minute), by: actor.name }]
  return { next, error: validateVendorPayouts(next, previous, documents, actor), saved: () => applyVendorPayoutAudit(next, previous, documents, actor, at(minute)) }
}

const payment = (overrides = {}) => ({
  id: 'payment-1',
  reference: 'UTR-0001',
  amount: 400,
  method: 'Bank Transfer',
  paymentDate: '2026-11-26',
  note: '',
  ...overrides,
})

test('records a partial vendor payment with server actor/time and derived balance', () => {
  const approved = approvedPayout()
  const result = addPayment(approved, payment(), 'Partially Paid')
  assert.equal(result.error, '')
  const saved = result.saved()
  const payout = payoutFrom(saved)
  assert.equal(payout.status, 'Partially Paid')
  assert.equal(payout.paidAmount, 400)
  assert.equal(payout.balanceAmount, 680)
  assert.equal(payout.payments[0].recordedAt, at(3))
  assert.equal(payout.payments[0].recordedBy, owner.name)
  assert.equal(payout.history.at(-1).status, 'Partially Paid')
})

test('completes a payout only when cumulative payments equal the net payable', () => {
  const approved = approvedPayout()
  const partial = addPayment(approved, payment(), 'Partially Paid').saved()
  const clientCopy = clone(partial)
  const clientPayout = payoutFrom(clientCopy)
  const oldPayment = { ...clientPayout.payments[0] }
  delete oldPayment.recordedAt
  delete oldPayment.recordedBy
  for (const field of [
    'candidateId', 'candidate', 'client', 'role', 'vendorInvoiceAmount', 'vendorPan', 'vendorGstin',
    'commissionRateSnapshot', 'commissionCapSnapshot', 'gstAmount', 'tdsAmount', 'grossAmount', 'netPayable',
    'createdAt', 'createdBy', 'submittedAt', 'submittedBy', 'approvedAt', 'approvedBy', 'paidAt', 'paidBy',
    'paidAmount', 'balanceAmount', 'updatedAt', 'updatedBy', 'cancelledAt', 'cancelledBy',
  ]) delete clientPayout[field]
  clientPayout.payments = [oldPayment, payment({ id: 'payment-2', reference: 'UTR-0002', amount: 680 })]
  clientPayout.status = 'Paid'
  clientPayout.history = [{ status: 'Paid', at: at(4), by: owner.name }]
  assert.equal(validateVendorPayouts(clientCopy, partial, documents, owner), '')
  const saved = applyVendorPayoutAudit(clientCopy, partial, documents, owner, at(4))
  const payout = payoutFrom(saved)
  assert.equal(payout.status, 'Paid')
  assert.equal(payout.paidAmount, 1080)
  assert.equal(payout.balanceAmount, 0)
  assert.equal(payout.payments[0].recordedAt, at(3))
  assert.equal(payout.payments[1].recordedAt, at(4))
  assert.equal(payout.paidBy, owner.name)
})

test('rejects payment totals above the approved net payable', () => {
  const approved = approvedPayout()
  const result = addPayment(approved, payment({ amount: 1080.01 }), 'Paid')
  assert.match(result.error, /exceed the net payable/)
})

test('rejects duplicate payment references within the vendor payout ledger', () => {
  const approved = approvedPayout()
  const next = clone(approved)
  const payout = payoutFrom(next)
  payout.payments = [
    payment({ id: 'payment-1', amount: 100 }),
    payment({ id: 'payment-2', reference: 'utr-0001', amount: 200 }),
  ]
  payout.status = 'Partially Paid'
  assert.match(validateVendorPayouts(next, approved, documents, owner), /references must be unique/)
})

test('rejects duplicate payment IDs across the workspace', () => {
  const secondInvoice = { ...invoice, id: 'vendor-invoice-2', vendorId: 'vendor-2', relatedRecordId: 'vendor-2', reference: 'AP-2026-002' }
  const secondPlacement = { ...placement, id: 'placement-2', vendorId: 'vendor-2', fee: 10000 }
  const first = {
    ...draftPayout(),
    status: 'Approved',
    netPayable: 1080,
    grossAmount: 1180,
    payments: [],
    history: [{ status: 'Draft', at: at(0), by: owner.name }, { status: 'Approved', at: at(1), by: owner.name }],
  }
  const second = {
    ...draftPayout({ id: 'payout-2', payoutNumber: 'VPO-2026-0002', placementId: 'placement-2', vendorInvoiceId: 'vendor-invoice-2', vendorInvoice: 'AP-2026-002' }),
    status: 'Approved',
    netPayable: 1080,
    grossAmount: 1180,
    payments: [],
    history: [{ status: 'Draft', at: at(0), by: owner.name }, { status: 'Approved', at: at(1), by: owner.name }],
  }
  const previous = {
    workspaceData: {
      Vendors: [vendor([first]), { ...vendor([second]), id: 'vendor-2', name: 'Second Vendor' }],
      Placements: [placement, secondPlacement],
    },
  }
  const next = clone(previous)
  payoutFrom(next).payments = [payment({ id: 'same-payment-id', reference: 'UTR-0001', amount: 100 })]
  payoutFrom(next).status = 'Partially Paid'
  next.workspaceData.Vendors[1].payouts[0].payments = [payment({ id: 'same-payment-id', reference: 'UTR-0002', amount: 100 })]
  next.workspaceData.Vendors[1].payouts[0].status = 'Partially Paid'
  assert.match(validateVendorPayouts(next, previous, [...documents, secondInvoice], owner), /payment IDs must be unique/)
})

test('rejects invalid payment method, date, reference and amount precision', () => {
  const approved = approvedPayout()
  for (const invalid of [
    payment({ method: 'Crypto' }),
    payment({ paymentDate: '2026-02-30' }),
    payment({ reference: ' ' }),
    payment({ amount: 1.001 }),
  ]) {
    const result = addPayment(approved, invalid, 'Partially Paid')
    assert.notEqual(result.error, '')
  }
})

test('only the agency owner can record vendor payout payments', () => {
  const approved = approvedPayout()
  const result = addPayment(approved, payment(), 'Partially Paid', editor)
  assert.match(result.error, /Only the agency owner/)
})

test('payments cannot be added before the payout is approved', () => {
  const draft = createSavedDraft()
  const result = addPayment(draft, payment(), 'Partially Paid')
  assert.match(result.error, /approved or partially paid/)
})

test('existing payment entries cannot be edited or removed', () => {
  const approved = approvedPayout()
  const partial = addPayment(approved, payment(), 'Partially Paid').saved()
  const next = clone(partial)
  payoutFrom(next).payments[0].amount = 399
  assert.match(validateVendorPayouts(next, partial, documents, owner), /append-only/)
})

test('a payout cannot be marked Paid without an appended payment entry', () => {
  const approved = approvedPayout()
  const next = clone(approved)
  payoutFrom(next).status = 'Paid'
  assert.match(validateVendorPayouts(next, approved, documents, owner), /Paid states require payment entries/)
})

test('allows an owner to cancel an unpaid draft while preserving its audit history', () => {
  const draft = createSavedDraft()
  const cancelled = moveStatus(draft, 'Cancelled', owner, 5)
  const payout = payoutFrom(cancelled)
  assert.equal(payout.status, 'Cancelled')
  assert.equal(payout.cancelledBy, owner.name)
  assert.equal(payout.balanceAmount, 0)
})

test('rejects cancellation by non-owners and after a payment has been recorded', () => {
  const draft = createSavedDraft()
  const unauthorized = clone(draft)
  payoutFrom(unauthorized).status = 'Cancelled'
  assert.match(validateVendorPayouts(unauthorized, draft, documents, editor), /Only the agency owner/)
  const partial = addPayment(approvedPayout(), payment(), 'Partially Paid').saved()
  const cancelPaid = clone(partial)
  payoutFrom(cancelPaid).status = 'Cancelled'
  assert.match(validateVendorPayouts(cancelPaid, partial, documents, owner), /move Draft → Pending Approval → Approved/)
})

test('preserves legacy Paid payouts without inventing historical payment references', () => {
  const draft = createSavedDraft()
  const legacy = clone(draft)
  const payout = payoutFrom(legacy)
  payout.status = 'Paid'
  payout.paidAt = at(6)
  payout.paidBy = owner.name
  payout.history = [...payout.history, { status: 'Paid', at: at(6), by: owner.name }]
  const unchanged = clone(legacy)
  assert.equal(validateVendorPayouts(unchanged, legacy, documents, owner), '')
  const normalized = applyVendorPayoutAudit(unchanged, legacy, documents, owner, at(7))
  assert.equal(payoutFrom(normalized).paidAmount, 1080)
  assert.equal(payoutFrom(normalized).balanceAmount, 0)
  assert.deepEqual(payoutFrom(normalized).payments, [])
})

test('preserves server payout snapshots when the browser submits only editable fields', () => {
  const draft = createSavedDraft()
  const next = clone(draft)
  const clientPayout = payoutFrom(next)
  for (const field of [
    'candidateId', 'candidate', 'client', 'role', 'vendorInvoiceAmount', 'vendorPan', 'vendorGstin',
    'commissionRateSnapshot', 'commissionCapSnapshot', 'gstAmount', 'tdsAmount', 'grossAmount', 'netPayable',
    'createdAt', 'createdBy', 'paidAmount', 'balanceAmount', 'updatedAt', 'updatedBy',
  ]) delete clientPayout[field]
  clientPayout.status = 'Pending Approval'
  clientPayout.history = [{ status: 'Pending Approval', at: at(8), by: editor.name }]
  assert.equal(validateVendorPayouts(next, draft, documents, editor), '')
  const saved = applyVendorPayoutAudit(next, draft, documents, editor, at(8))
  const payout = payoutFrom(saved)
  assert.equal(payout.status, 'Pending Approval')
  assert.equal(payout.candidate, 'Asha Rao')
  assert.equal(payout.grossAmount, 1180)
  assert.equal(payout.netPayable, 1080)
  assert.equal(payout.createdBy, owner.name)
  assert.equal(payout.history.at(-1).by, editor.name)
})
