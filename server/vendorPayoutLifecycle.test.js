import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyVendorPayoutAudit, isVendorInvoiceReferencedByPayout, validateVendorPayouts } from './vendorPayoutLifecycle.js'

const owner = { id: 'owner-1', name: 'Agency Owner', isOwner: true }
const editor = { id: 'editor-1', name: 'Recruiter Editor', isOwner: false }
const vendor = (overrides = {}) => ({
  id: 'vendor-1',
  name: 'Apex Talent Partners',
  status: 'Active',
  commissionRate: 10,
  pan: 'ABCDE1234F',
  gstin: '27ABCDE1234F1Z5',
  payouts: [],
  ...overrides,
})
const placement = (overrides = {}) => ({
  id: 'placement-1',
  status: 'Joined',
  vendorId: 'vendor-1',
  candidateId: 'candidate-1',
  candidate: 'Asha Rao',
  client: 'Northstar',
  role: 'Account Executive',
  fee: 10000,
  ...overrides,
})
const invoice = (overrides = {}) => ({
  id: 'vendor-invoice-1',
  type: 'Invoice',
  relatedRecordType: 'Vendors',
  relatedRecordId: 'vendor-1',
  vendorId: 'vendor-1',
  reference: 'AP-2026-001',
  amount: 1180,
  ...overrides,
})
const payout = (overrides = {}) => ({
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
const workspace = ({ vendors = [vendor()], placements = [placement()] } = {}) => ({
  workspaceData: { Vendors: vendors, Placements: placements },
})
const documents = [invoice()]
const recorded = (overrides = {}) => ({
  ...payout(),
  createdAt: '2026-11-26T08:00:00.000Z',
  createdBy: 'Agency Owner',
  submittedAt: '',
  submittedBy: '',
  approvedAt: '',
  approvedBy: '',
  paidAt: '',
  paidBy: '',
  updatedAt: '2026-11-26T08:00:00.000Z',
  gstAmount: 180,
  tdsAmount: 100,
  grossAmount: 1180,
  netPayable: 1080,
  vendorInvoiceAmount: 1180,
  vendorPan: 'ABCDE1234F',
  vendorGstin: '27ABCDE1234F1Z5',
  commissionRateSnapshot: 10,
  commissionCapSnapshot: 1000,
  history: [{ status: 'Draft', at: '2026-11-26T08:00:00.000Z', by: 'Agency Owner' }],
  ...overrides,
})

test('retains a vendor invoice while any payout references its document ID', () => {
  const withPayout = workspace({ vendors: [vendor({ payouts: [payout()] })] })
  assert.equal(isVendorInvoiceReferencedByPayout(withPayout, 'vendor-invoice-1'), true)
  assert.equal(isVendorInvoiceReferencedByPayout(withPayout, 'other-invoice'), false)
})

test('accepts a joined-placement payout with invoice-linked GST and TDS and computes gross/net values', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout()] })] })
  assert.equal(validateVendorPayouts(next, null, documents, owner), '')
  const audited = applyVendorPayoutAudit(next, null, documents, owner, '2026-11-26T09:00:00.000Z')
  const saved = audited.workspaceData.Vendors[0].payouts[0]
  assert.equal(saved.gstAmount, 180)
  assert.equal(saved.tdsAmount, 100)
  assert.equal(saved.grossAmount, 1180)
  assert.equal(saved.netPayable, 1080)
  assert.equal(saved.vendorInvoiceAmount, 1180)
  assert.equal(saved.commissionCapSnapshot, 1000)
})

test('server stamps creator, timestamp, tax identity and draft history instead of trusting client metadata', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout({
    createdAt: '1999-01-01T00:00:00.000Z',
    createdBy: 'Forged',
    paidAt: '1999-01-01T00:00:00.000Z',
    history: [{ status: 'Paid', at: '1999-01-01T00:00:00.000Z', by: 'Forged' }],
  })] })] })
  const saved = applyVendorPayoutAudit(next, null, documents, owner, '2026-11-26T09:00:00.000Z').workspaceData.Vendors[0].payouts[0]
  assert.equal(saved.createdAt, '2026-11-26T09:00:00.000Z')
  assert.equal(saved.createdBy, 'Agency Owner')
  assert.equal(saved.paidAt, '')
  assert.deepEqual(saved.history, [{ status: 'Draft', at: '2026-11-26T09:00:00.000Z', by: 'Agency Owner' }])
})

test('rejects a payout unless its placement is Joined', () => {
  const next = workspace({ placements: [placement({ status: 'Offered' })], vendors: [vendor({ payouts: [payout()] })] })
  assert.match(validateVendorPayouts(next, null, documents, owner), /Joined placement/)
})

test('rejects a placement attributed to another vendor', () => {
  const next = workspace({ placements: [placement({ vendorId: 'vendor-2' })], vendors: [vendor({ payouts: [payout()] })] })
  assert.match(validateVendorPayouts(next, null, documents, owner), /not attributed/)
})

test('rejects a commission base above the configured placement commission cap', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout({ amount: 1000.01 })] })] })
  assert.match(validateVendorPayouts(next, null, documents, owner), /commission cap/)
})

test('rejects a payout with more than two decimal places', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout({ amount: 1000.001 })] })] })
  assert.match(validateVendorPayouts(next, null, documents, owner), /two decimal places/)
})

test('rejects an invalid due date', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout({ dueDate: '2026-02-30' })] })] })
  assert.match(validateVendorPayouts(next, null, documents, owner), /valid calendar date/)
})

test('rejects a vendor invoice document owned by another vendor', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout()] })] })
  const foreignInvoice = [invoice({ vendorId: 'vendor-2', relatedRecordId: 'vendor-2' })]
  assert.match(validateVendorPayouts(next, null, foreignInvoice, owner), /does not belong to this vendor/)
})

test('rejects a payout without a linked invoice or manual invoice reference', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout({ vendorInvoiceId: null, vendorInvoice: '' })] })] })
  assert.match(validateVendorPayouts(next, null, [], owner), /invoice document or manual/)
})

test('rejects an invoice-linked gross settlement above the vendor invoice amount', () => {
  const next = workspace({ vendors: [vendor({ payouts: [payout()] })] })
  assert.match(validateVendorPayouts(next, null, [invoice({ amount: 1179.99 })], owner), /gross settlements exceed/)
})

test('rejects aggregate gross settlements that exceed one vendor invoice across multiple payouts', () => {
  const secondPlacement = placement({ id: 'placement-2', fee: 10000 })
  const first = payout({ amount: 500 })
  const second = payout({ id: 'payout-2', payoutNumber: 'VPO-2026-0002', placementId: 'placement-2', amount: 500 })
  const next = workspace({ placements: [placement(), secondPlacement], vendors: [vendor({ payouts: [first, second] })] })
  assert.match(validateVendorPayouts(next, null, [invoice({ amount: 1000 })], owner), /gross settlements exceed/)
})

test('requires valid vendor GSTIN and an uploaded vendor invoice when GST is charged', () => {
  const missingGstin = workspace({ vendors: [vendor({ gstin: '', payouts: [payout()] })] })
  assert.match(validateVendorPayouts(missingGstin, null, documents, owner), /valid vendor GSTIN/)
  const missingInvoice = workspace({ vendors: [vendor({ payouts: [payout({ vendorInvoiceId: null, vendorInvoice: 'MANUAL-1' })] })] })
  assert.match(validateVendorPayouts(missingInvoice, null, [], owner), /GST-bearing vendor payouts/)
})

test('rejects a vendor PAN that does not match the PAN embedded in GSTIN', () => {
  const mismatch = workspace({ vendors: [vendor({ pan: 'AAAAA1111A', payouts: [payout()] })] })
  assert.match(validateVendorPayouts(mismatch, null, documents, owner), /PAN must match/)
})

test('accepts a manual vendor invoice reference when no GST invoice document is linked', () => {
  const manual = workspace({ vendors: [vendor({ payouts: [payout({ vendorInvoiceId: null, vendorInvoice: 'MANUAL-AP-77', gstRate: 0, tdsRate: 0, tdsSection: '' })] })] })
  assert.equal(validateVendorPayouts(manual, null, [], owner), '')
})

test('requires vendor PAN and a TDS section when TDS is withheld', () => {
  const missingPan = workspace({ vendors: [vendor({ pan: '', payouts: [payout()] })] })
  assert.match(validateVendorPayouts(missingPan, null, documents, owner), /valid vendor PAN/)
  const missingSection = workspace({ vendors: [vendor({ payouts: [payout({ tdsSection: '' })] })] })
  assert.match(validateVendorPayouts(missingSection, null, documents, owner), /applicable TDS section/)
})

test('rejects malformed PAN and out-of-range tax rates', () => {
  const malformedPan = workspace({ vendors: [vendor({ pan: 'BADPAN', payouts: [payout()] })] })
  assert.match(validateVendorPayouts(malformedPan, null, documents, owner), /valid vendor PAN/)
  const invalidRate = workspace({ vendors: [vendor({ payouts: [payout({ gstRate: 101 })] })] })
  assert.match(validateVendorPayouts(invalidRate, null, documents, owner), /rates must be between/)
})

test('requires an active vendor and a positive commission rate for a new payout', () => {
  const inactive = workspace({ vendors: [vendor({ status: 'Inactive', payouts: [payout()] })] })
  assert.match(validateVendorPayouts(inactive, null, documents, owner), /Only active vendors/)
  const noRate = workspace({ vendors: [vendor({ commissionRate: 0, payouts: [payout()] })] })
  assert.match(validateVendorPayouts(noRate, null, documents, owner), /valid vendor commission rate/)
})

test('rejects duplicate payout IDs and payout numbers across vendors', () => {
  const firstVendor = vendor({ payouts: [payout()] })
  const secondVendor = vendor({ id: 'vendor-2', name: 'Second Vendor', payouts: [payout({ id: 'payout-2' })] })
  const next = workspace({ vendors: [firstVendor, secondVendor] })
  assert.match(validateVendorPayouts(next, null, documents, owner), /reference numbers must be unique/)
  const duplicateIdVendor = vendor({ id: 'vendor-2', name: 'Second Vendor', payouts: [payout({ payoutNumber: 'VPO-2026-0002' })] })
  assert.match(validateVendorPayouts(workspace({ vendors: [firstVendor, duplicateIdVendor] }), null, documents, owner), /record IDs must be unique/)
})

test('prevents deletion of vendor payout records and vendor records with payout history', () => {
  const previous = workspace({ vendors: [vendor({ payouts: [recorded()] })] })
  const removedPayout = workspace({ vendors: [vendor({ payouts: [] })] })
  assert.match(validateVendorPayouts(removedPayout, previous, documents, owner), /cannot be deleted/)
  const removedVendor = workspace({ vendors: [] })
  assert.match(validateVendorPayouts(removedVendor, previous, documents, owner), /vendor with payout history cannot be deleted/)
})

test('keeps existing payout financial terms immutable', () => {
  const previous = workspace({ vendors: [vendor({ payouts: [recorded()] })] })
  const next = workspace({ vendors: [vendor({ payouts: [recorded({ amount: 900 })] })] })
  assert.match(validateVendorPayouts(next, previous, documents, owner), /immutable/)
})

test('rejects payout status skips and non-owner approval', () => {
  const previous = workspace({ vendors: [vendor({ payouts: [recorded()] })] })
  const skipped = recorded({ status: 'Paid', paidAt: '2026-11-26T10:00:00.000Z', history: [{ status: 'Draft', at: '2026-11-26T08:00:00.000Z', by: 'Agency Owner' }, { status: 'Paid', at: '2026-11-26T10:00:00.000Z', by: 'Recruiter Editor' }] })
  assert.match(validateVendorPayouts(workspace({ vendors: [vendor({ payouts: [skipped] })] }), previous, documents, owner), /Paid states require payment entries/)
  const pending = recorded({ status: 'Pending Approval', history: [...recorded().history, { status: 'Pending Approval', at: '2026-11-26T09:00:00.000Z', by: 'Recruiter Editor' }] })
  const pendingWorkspace = workspace({ vendors: [vendor({ payouts: [pending] })] })
  const pendingPrevious = workspace({ vendors: [vendor({ payouts: [pending] })] })
  const approved = { ...pending, status: 'Approved', history: [...pending.history, { status: 'Approved', at: '2026-11-26T10:00:00.000Z', by: 'Recruiter Editor' }] }
  assert.match(validateVendorPayouts(workspace({ vendors: [vendor({ payouts: [approved] })] }), pendingPrevious, documents, editor), /Only the agency owner/)
})

test('owner approval is audited with server actor and timestamp', () => {
  const previousPayout = recorded()
  const nextPayout = { ...previousPayout, status: 'Pending Approval', history: [...previousPayout.history, { status: 'Pending Approval', at: 'client-time', by: 'Client supplied' }] }
  const previous = workspace({ vendors: [vendor({ payouts: [previousPayout] })] })
  const next = workspace({ vendors: [vendor({ payouts: [nextPayout] })] })
  assert.equal(validateVendorPayouts(next, previous, documents, owner), '')
  const saved = applyVendorPayoutAudit(next, previous, documents, owner, '2026-11-26T09:00:00.000Z').workspaceData.Vendors[0].payouts[0]
  assert.deepEqual(saved.history.at(-1), { status: 'Pending Approval', at: '2026-11-26T09:00:00.000Z', by: 'Agency Owner' })
  assert.equal(saved.submittedBy, 'Agency Owner')
  assert.equal(saved.createdBy, 'Agency Owner')
})

test('owner payment stamps paidAt and paidBy on the server', () => {
  const pending = recorded({ status: 'Approved', history: [...recorded().history, { status: 'Pending Approval', at: '2026-11-26T08:30:00.000Z', by: 'Agency Owner' }, { status: 'Approved', at: '2026-11-26T08:45:00.000Z', by: 'Agency Owner' }] })
  const previous = workspace({ vendors: [vendor({ payouts: [pending] })] })
  const paid = {
    ...pending,
    status: 'Paid',
    paidAt: 'forged',
    payments: [{ id: 'payment-1', reference: 'UTR-PAID-1', amount: 1080, method: 'Bank Transfer', paymentDate: '2026-11-26' }],
    history: [...pending.history, { status: 'Paid', at: 'forged', by: 'Forged' }],
  }
  const next = workspace({ vendors: [vendor({ payouts: [paid] })] })
  assert.equal(validateVendorPayouts(next, previous, documents, owner), '')
  const saved = applyVendorPayoutAudit(next, previous, documents, owner, '2026-11-26T10:00:00.000Z').workspaceData.Vendors[0].payouts[0]
  assert.equal(saved.paidAt, '2026-11-26T10:00:00.000Z')
  assert.equal(saved.paidBy, 'Agency Owner')
  assert.equal(saved.paidAmount, 1080)
  assert.equal(saved.balanceAmount, 0)
  assert.equal(saved.payments[0].recordedAt, '2026-11-26T10:00:00.000Z')
  assert.equal(saved.payments[0].recordedBy, 'Agency Owner')
  assert.deepEqual(saved.history.at(-1), { status: 'Paid', at: '2026-11-26T10:00:00.000Z', by: 'Agency Owner' })
})

test('accepts unchanged legacy payout rows without a tax snapshot', () => {
  const legacy = { id: 'legacy-1', payoutNumber: 'VPO-LEGACY-1', placementId: 'placement-1', amount: 500, status: 'Paid', history: [{ status: 'Paid', at: '2026-10-01T00:00:00.000Z', by: 'Owner' }] }
  const previous = workspace({ vendors: [vendor({ payouts: [legacy] })] })
  const next = workspace({ vendors: [vendor({ payouts: [legacy] })] })
  assert.equal(validateVendorPayouts(next, previous, [], owner), '')
})
