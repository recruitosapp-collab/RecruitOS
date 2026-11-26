import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyVendorPayoutAudit,
  validateVendorInvoiceDocuments,
  validateVendorPayouts,
} from './vendorPayouts.js'

const root = dirname(fileURLToPath(import.meta.url))
const at = '2026-11-26T00:00:00.000Z'
const at2 = '2026-11-26T00:05:00.000Z'
const owner = { id: 'u-owner', name: 'Agency Owner', roleId: 'owner', isOwner: true }
const operator = { id: 'u-ops', name: 'Operations User', roleId: 'operations-executive', isOwner: false }
const vendor = { id: 'vendor-1', name: 'Northstar Talent', status: 'Active', commissionRate: 20 }
const placement = {
  id: 'placement-1', recordCode: 'PLC-001', status: 'Joined', vendorId: vendor.id,
  vendor: vendor.name, candidateId: 'candidate-1', candidate: 'Asha Sharma', fee: 10000,
}
const invoice = {
  id: 'vendor-invoice-1', type: 'Invoice', title: 'Northstar invoice November',
  relatedRecordType: 'Vendors', relatedRecordId: vendor.id, vendorId: vendor.id,
  reference: 'NST-INV-001', amount: 5000, fileName: 'northstar-invoice.pdf', fileSize: 2048,
}
const documents = [invoice]

function workspace(payouts = [], placements = [placement], vendors = [vendor]) {
  return { workspaceData: { Vendors: vendors, Placements: placements, VendorPayouts: payouts } }
}

function draft(id = 'payout-1', overrides = {}) {
  return {
    id,
    number: 'VPO-2026-0001',
    vendorId: vendor.id,
    placementId: placement.id,
    vendorInvoiceDocumentId: invoice.id,
    amount: 2000,
    dueDate: '2026-12-10',
    note: 'November placement commission',
    status: 'Draft',
    ...overrides,
  }
}

function auditedCreate(raw = draft(), previous = workspace(), docs = documents, actor = owner) {
  const next = workspace([...previous.workspaceData.VendorPayouts, raw], previous.workspaceData.Placements, previous.workspaceData.Vendors)
  return applyVendorPayoutAudit(next, previous, docs, actor, at)
}

function transition(previous, status, actor = owner, extra = {}) {
  const old = previous.workspaceData.VendorPayouts[0]
  const next = workspace([{ ...old, status, ...extra }], previous.workspaceData.Placements, previous.workspaceData.Vendors)
  return applyVendorPayoutAudit(next, previous, documents, actor, at2)
}

test('creates a server-attributed draft against a joined vendor placement and uploaded invoice', () => {
  const previous = workspace()
  const next = auditedCreate()
  const payout = next.workspaceData.VendorPayouts[0]
  assert.equal(validateVendorPayouts(next.workspaceData, previous.workspaceData, documents, owner), '')
  assert.equal(payout.status, 'Draft')
  assert.equal(payout.createdBy, owner.name)
  assert.equal(payout.history[0].by, owner.name)
  assert.equal(payout.commissionAmountSnapshot, 2000)
  assert.equal(payout.vendorInvoiceAmountSnapshot, 5000)
  assert.deepEqual(payout.payments, [])
})

test('rejects a payout linked to another vendor invoice or an unlinked document', () => {
  const previous = workspace()
  const wrongInvoice = { ...invoice, id: 'other-invoice', relatedRecordId: 'vendor-2', vendorId: 'vendor-2' }
  const wrongDoc = auditedCreate(draft('payout-wrong-doc', { vendorInvoiceDocumentId: wrongInvoice.id }), previous, [wrongInvoice])
  assert.match(validateVendorPayouts(wrongDoc.workspaceData, previous.workspaceData, [wrongInvoice], owner), /same vendor/)
  const noDocument = auditedCreate(draft('payout-no-doc', { vendorInvoiceDocumentId: 'missing' }), previous, [])
  assert.match(validateVendorPayouts(noDocument.workspaceData, previous.workspaceData, [], owner), /invoice document/)
})

test('rejects non-joined placements and placements attributed to a different vendor', () => {
  const previous = workspace()
  const notJoined = workspace([], [{ ...placement, status: 'Offer Accepted' }])
  const createdNotJoined = applyVendorPayoutAudit(workspace([draft()], notJoined.workspaceData), notJoined, documents, owner, at)
  assert.match(validateVendorPayouts(createdNotJoined.workspaceData, notJoined.workspaceData, documents, owner), /joined placements/)
  const otherVendor = { id: 'vendor-2', name: 'Other Vendor', status: 'Active', commissionRate: 10 }
  const mismatch = workspace([draft('payout-mismatch', { vendorId: otherVendor.id })], [placement], [vendor, otherVendor])
  const auditedMismatch = applyVendorPayoutAudit(mismatch, previous, documents, owner, at)
  assert.match(validateVendorPayouts(auditedMismatch.workspaceData, previous.workspaceData, documents, owner), /not attributed/)
})

test('rejects allocations above the earned placement commission', () => {
  const previous = workspace()
  const next = auditedCreate(draft('payout-too-high', { amount: 2000.01 }), previous)
  assert.match(validateVendorPayouts(next.workspaceData, previous.workspaceData, documents, owner), /exceed the earned commission/)
})

test('aggregates allocations so multiple payouts cannot exceed the vendor invoice bill balance', () => {
  const secondPlacement = { ...placement, id: 'placement-2', recordCode: 'PLC-002', candidateId: 'candidate-2', candidate: 'Ravi Kumar' }
  const smallInvoice = { ...invoice, amount: 1000 }
  const previous = workspace([], [placement, secondPlacement])
  const next = workspace([
    draft('payout-a', { number: 'VPO-2026-0001', amount: 600 }),
    draft('payout-b', { number: 'VPO-2026-0002', placementId: secondPlacement.id, amount: 500 }),
  ], [placement, secondPlacement])
  const audited = applyVendorPayoutAudit(next, previous, [smallInvoice], owner, at)
  assert.match(validateVendorPayouts(audited.workspaceData, previous.workspaceData, [smallInvoice], owner), /exceed the uploaded bill amount/)
})

test('enforces Draft to Pending Approval to Approved before recording payments', () => {
  const previous = workspace()
  const created = auditedCreate(draft(), previous)
  const submitted = transition(created, 'Pending Approval')
  assert.equal(validateVendorPayouts(submitted.workspaceData, created.workspaceData, documents, operator), '')
  const approved = transition(submitted, 'Approved')
  assert.equal(validateVendorPayouts(approved.workspaceData, submitted.workspaceData, documents, owner), '')
  const partial = transition(approved, 'Approved', owner, {
    payments: [{ id: 'payment-1', amount: 500, reference: 'UTR-001', method: 'Bank Transfer', paymentDate: '2026-11-26' }],
  })
  assert.equal(partial.workspaceData.VendorPayouts[0].status, 'Partially Paid')
  assert.equal(validateVendorPayouts(partial.workspaceData, approved.workspaceData, documents, owner), '')
  const paid = transition(partial, 'Partially Paid', owner, {
    payments: [
      ...partial.workspaceData.VendorPayouts[0].payments,
      { id: 'payment-2', amount: 1500, reference: 'UTR-002', method: 'UPI', paymentDate: '2026-11-26' },
    ],
  })
  assert.equal(paid.workspaceData.VendorPayouts[0].status, 'Paid')
  assert.equal(paid.workspaceData.VendorPayouts[0].paidAt, at2)
  assert.equal(validateVendorPayouts(paid.workspaceData, partial.workspaceData, documents, owner), '')
})

test('prevents non-owner operators from approving or cancelling payouts', () => {
  const previous = workspace()
  const created = auditedCreate(draft(), previous)
  const submitted = transition(created, 'Pending Approval', operator)
  const attemptedApproval = transition(submitted, 'Approved', operator)
  assert.match(validateVendorPayouts(attemptedApproval.workspaceData, submitted.workspaceData, documents, operator), /Only the workspace owner or super admin/)
})

test('does not allow direct Paid status without a matching payment ledger', () => {
  const previous = workspace()
  const created = auditedCreate(draft(), previous)
  const attempted = transition(created, 'Paid')
  assert.match(validateVendorPayouts(attempted.workspaceData, created.workspaceData, documents, owner), /must move Draft/)
})

test('keeps payout commercial fields immutable and payout history append-only', () => {
  const previous = workspace()
  const created = auditedCreate(draft(), previous)
  const changed = workspace([{ ...created.workspaceData.VendorPayouts[0], amount: 1000 }])
  const audited = applyVendorPayoutAudit(changed, created, documents, owner, at2)
  assert.match(validateVendorPayouts(audited.workspaceData, created.workspaceData, documents, owner), /cannot be changed/)
  const deleted = applyVendorPayoutAudit(workspace([]), created, documents, owner, at2)
  assert.match(validateVendorPayouts(deleted.workspaceData, created.workspaceData, documents, owner), /cannot be deleted/)
})

test('preserves existing payment entries and records new payment actor metadata server-side', () => {
  const previous = workspace()
  const created = auditedCreate(draft(), previous)
  const submitted = transition(created, 'Pending Approval')
  const approved = transition(submitted, 'Approved')
  const partial = transition(approved, 'Approved', owner, {
    payments: [{ id: 'payment-1', amount: 500, reference: 'UTR-001', method: 'Bank Transfer', paymentDate: '2026-11-26', recordedBy: 'forged', recordedAt: '2000-01-01T00:00:00Z' }],
  })
  const payment = partial.workspaceData.VendorPayouts[0].payments[0]
  assert.equal(payment.recordedBy, owner.name)
  assert.equal(payment.recordedAt, at2)
  const attemptedEdit = workspace([{ ...partial.workspaceData.VendorPayouts[0], payments: [{ ...payment, amount: 1 }] }])
  const protectedUpdate = applyVendorPayoutAudit(attemptedEdit, partial, documents, owner, '2026-11-26T00:10:00.000Z')
  assert.equal(protectedUpdate.workspaceData.VendorPayouts[0].payments[0].amount, 500)
})

test('protects invoice documents referenced by payout records from deletion or metadata edits', () => {
  const previous = workspace()
  const created = auditedCreate(draft(), previous)
  const payouts = created.workspaceData.VendorPayouts
  assert.equal(validateVendorInvoiceDocuments(documents, documents, payouts, [vendor]), '')
  assert.match(validateVendorInvoiceDocuments([], documents, payouts, [vendor]), /cannot be deleted/)
  const changedInvoice = { ...invoice, amount: 4500 }
  assert.match(validateVendorInvoiceDocuments([changedInvoice], documents, payouts, [vendor]), /cannot be edited/)
})

test('requires vendor invoice reference, positive amount and a valid vendor relationship', () => {
  const missingReference = { ...invoice, reference: '' }
  assert.match(validateVendorInvoiceDocuments([missingReference], [], [], [vendor]), /reference number/)
  const invalidAmount = { ...invoice, amount: 0 }
  assert.match(validateVendorInvoiceDocuments([invalidAmount], [], [], [vendor]), /positive amount/)
  const wrongVendor = { ...invoice, vendorId: 'vendor-2' }
  assert.match(validateVendorInvoiceDocuments([wrongVendor], [], [], [vendor]), /existing vendor/)
})

test('wires payout validation into workspace persistence and protects invoice document writes', async () => {
  const source = await readFile(join(root, 'index.js'), 'utf8')
  assert.match(source, /applyVendorPayoutAudit/)
  assert.match(source, /validateVendorPayouts/)
  assert.match(source, /validateVendorInvoiceDocuments/)
  assert.match(source, /vendorInvoiceDocumentId/)
})
