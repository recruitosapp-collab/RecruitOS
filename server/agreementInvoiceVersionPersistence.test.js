import test from 'node:test'
import assert from 'node:assert/strict'
import { applyInvoiceAgreementSnapshots, applyInvoiceAudit } from './financeValidation.js'

const agreement = {
  id: 'agreement-1', agreement: 'Recruitment Services Agreement', clientId: 'client-1', client: 'Northstar',
  type: 'Contingency', feeModel: 'Contingency percentage', feeRate: 10, fixedFee: 0,
  retainerAmount: 0, shortlistAmount: 0, completionAmount: 0, staffingRate: 0, staffingUnit: '',
  paymentTerms: 'Net 30', replacementDays: 90, noticePeriod: '30 days',
  startDate: '2026-01-01', endDate: '2026-12-31', value: 100000, currency: 'INR', status: 'Active',
  versions: [{ version: 2, savedAt: '2026-11-20T00:00:00.000Z', savedBy: 'Owner', savedById: 'owner-1', terms: { feeRate: 10, status: 'Active' } }],
}
const invoice = (overrides = {}) => ({
  id: 'invoice-1', invoice: 'INV-001', clientId: 'client-1', client: 'Northstar',
  agreementId: agreement.id, status: 'Draft', amount: 1000, subtotal: 1000, taxRate: 0,
  gstAmount: 0, tdsRate: 0, tdsAmount: 0, lineItems: [{ description: 'Placement fee', amount: 1000 }],
  adjustments: [], approvalHistory: [], ...overrides,
})
const workspace = (invoices) => ({ clients: [], workspaceData: { Agreements: [agreement], Invoices: invoices, Collections: [] } })
const actor = { id: 'user-1', name: 'Finance Manager' }

test('server stamps a new invoice with the current agreement version and canonical terms snapshot', () => {
  const next = workspace([invoice({ agreementVersion: 1, agreementTermsSnapshot: { feeRate: 99, capturedAt: 'forged' } })])
  const previous = workspace([])
  const saved = applyInvoiceAudit(next, previous, actor, { at: '2026-11-27T00:00:00.000Z', createId: () => 'event-1' })
  const record = saved.workspaceData.Invoices[0]
  assert.equal(record.agreementVersion, 2)
  assert.equal(record.agreementTermsSnapshot.feeRate, 10)
  assert.equal(record.agreementTermsSnapshot.status, 'Active')
  assert.equal(record.agreementTermsSnapshot.capturedAt, '2026-11-27T00:00:00.000Z')
})

test('existing invoice retains its captured agreement version when current agreement terms advance', () => {
  const captured = { feeModel: 'Contingency percentage', feeRate: 10, status: 'Active', capturedAt: '2026-10-01T00:00:00.000Z' }
  const existing = invoice({ agreementVersion: 1, agreementTermsSnapshot: captured, status: 'Sent', issued: '2026-10-01' })
  const next = workspace([{ ...existing, status: 'Paid' }])
  const previous = workspace([existing])
  const saved = applyInvoiceAudit(next, previous, actor, { at: '2026-11-27T00:00:00.000Z', createId: () => 'event-2' })
  const record = saved.workspaceData.Invoices[0]
  assert.equal(record.agreementVersion, 1)
  assert.deepEqual(record.agreementTermsSnapshot, captured)
})

test('manual invoices do not retain stale agreement version metadata', () => {
  const next = workspace([invoice({ agreementId: '', agreementVersion: 2, agreementTermsSnapshot: { feeRate: 10 } })])
  const saved = applyInvoiceAudit(next, workspace([]), actor, { at: '2026-11-27T00:00:00.000Z', createId: () => 'event-3' })
  assert.equal(saved.workspaceData.Invoices[0].agreementVersion, null)
  assert.equal(saved.workspaceData.Invoices[0].agreementTermsSnapshot, null)
})

test('final invoice snapshot uses the agreement version after the same transaction approves it', () => {
  const approvedAgreement = { ...agreement, status: 'Active', approvedAt: '2026-11-27T00:00:00.000Z', approvedBy: 'Owner', versions: [...agreement.versions, { version: 3, savedAt: '2026-11-27T00:00:00.000Z', savedBy: 'Owner', savedById: 'owner-1', terms: { feeRate: 10, status: 'Active' } }] }
  const next = { ...workspace([invoice({ agreementVersion: 2 })]), workspaceData: { ...workspace([invoice({ agreementVersion: 2 })]).workspaceData, Agreements: [approvedAgreement] } }
  const saved = applyInvoiceAgreementSnapshots(next, workspace([]), { at: '2026-11-27T00:00:00.000Z' })
  assert.equal(saved.workspaceData.Invoices[0].agreementVersion, 3)
  assert.equal(saved.workspaceData.Invoices[0].agreementTermsSnapshot.feeRate, 10)
  assert.equal(saved.workspaceData.Invoices[0].agreementTermsSnapshot.capturedAt, '2026-11-27T00:00:00.000Z')
})

test('final invoice snapshot never upgrades an existing invoice to a later agreement version', () => {
  const captured = { feeModel: 'Contingency percentage', feeRate: 10, status: 'Active', capturedAt: '2026-10-01T00:00:00.000Z' }
  const existing = invoice({ agreementVersion: 1, agreementTermsSnapshot: captured, status: 'Sent', issued: '2026-10-01' })
  const next = workspace([{ ...existing, status: 'Paid' }])
  const saved = applyInvoiceAgreementSnapshots(next, workspace([existing]))
  assert.equal(saved.workspaceData.Invoices[0].agreementVersion, 1)
  assert.deepEqual(saved.workspaceData.Invoices[0].agreementTermsSnapshot, captured)
})
