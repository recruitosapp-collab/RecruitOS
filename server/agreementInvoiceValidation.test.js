import assert from 'node:assert/strict'
import test from 'node:test'
import { validateFinanceWorkspace } from './financeValidation.js'

const agreement = (overrides = {}) => ({
  id: 'agreement-1',
  clientId: 'client-1',
  client: 'Northstar',
  status: 'Active',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  feeModel: 'Contingency percentage',
  feeRate: 10,
  fixedFee: 0,
  retainerAmount: 0,
  shortlistAmount: 0,
  completionAmount: 0,
  staffingRate: 0,
  staffingUnit: '',
  value: 0,
  ...overrides,
})

const candidate = { id: 'candidate-1', name: 'Asha Candidate' }
const placement = (overrides = {}) => ({
  id: 'placement-1',
  candidateId: candidate.id,
  candidate: candidate.name,
  client: 'Northstar',
  status: 'Joined',
  offerAmount: 10000,
  ...overrides,
})

const invoice = (overrides = {}) => ({
  id: 'invoice-1',
  invoice: 'INV-001',
  client: 'Northstar',
  clientId: 'client-1',
  amount: 1000,
  subtotal: 1000,
  taxRate: 0,
  gstAmount: 0,
  tdsRate: 0,
  tdsAmount: 0,
  status: 'Draft',
  lineItems: [{ candidateId: candidate.id, candidateName: candidate.name, description: 'Account Executive', amount: 1000 }],
  ...overrides,
})

const workspace = (record, contract = null, placements = [], candidates = [candidate], otherInvoices = []) => ({
  candidates,
  workspaceData: {
    Agreements: contract ? [contract] : [],
    Placements: placements,
    Invoices: [...otherInvoices, record],
    Collections: [],
  },
})

test('validates a placement fee against a joined placement and contingency agreement', () => {
  const contract = agreement()
  const record = invoice({
    agreementId: contract.id,
    billingModel: 'Placement Fee',
    agreementTermsSnapshot: { feeModel: contract.feeModel, feeRate: contract.feeRate },
  })
  assert.equal(validateFinanceWorkspace(workspace(record, contract, [placement()])), '')
})

test('rejects placement fees without a joined placement for the selected client', () => {
  const contract = agreement()
  const record = invoice({ agreementId: contract.id, billingModel: 'Placement Fee', agreementTermsSnapshot: { feeModel: contract.feeModel, feeRate: contract.feeRate } })
  assert.match(validateFinanceWorkspace(workspace(record, contract, [placement({ status: 'Offer Accepted' })])), /Joined placement/)
  assert.match(validateFinanceWorkspace(workspace(record, contract, [placement({ client: 'Different Client' })])), /Joined placement/)
})

test('requires a reason for a placement fee that differs from the agreed percentage', () => {
  const contract = agreement()
  const record = invoice({
    agreementId: contract.id,
    billingModel: 'Placement Fee',
    agreementTermsSnapshot: { feeModel: contract.feeModel, feeRate: contract.feeRate },
    lineItems: [{ candidateId: candidate.id, description: 'Account Executive', amount: 900 }],
    subtotal: 900,
    amount: 900,
  })
  assert.match(validateFinanceWorkspace(workspace(record, contract, [placement()])), /manual adjustment reason/)
  assert.equal(validateFinanceWorkspace(workspace({ ...record, manualAdjustmentReason: 'Approved negotiated fee exception' }, contract, [placement()])), '')
})

test('rejects an agreement linked to a different client or a non-active agreement', () => {
  const contract = agreement()
  const record = invoice({ agreementId: contract.id, billingModel: 'Placement Fee' })
  assert.match(validateFinanceWorkspace(workspace(record, agreement({ clientId: 'client-2', client: 'Other Client' }), [placement()])), /does not match/)
  assert.match(validateFinanceWorkspace(workspace(record, agreement({ status: 'Expired' }), [placement()])), /active client agreement/)
})

test('validates retained-search milestone amounts against the agreement schedule', () => {
  const contract = agreement({
    feeModel: 'Retained search',
    feeRate: 0,
    retainerAmount: 10000,
    shortlistAmount: 15000,
    completionAmount: 25000,
    value: 50000,
  })
  const record = invoice({
    agreementId: contract.id,
    billingModel: 'Retained Search',
    milestone: 'Initial Retainer',
    milestoneDate: '2026-11-20',
    milestoneAmount: 10000,
    candidateIds: [],
    candidateNames: [],
    candidate: '',
    lineItems: [{ description: 'Initial Retainer milestone', amount: 10000 }],
    subtotal: 10000,
    amount: 10000,
    agreementTermsSnapshot: { feeModel: contract.feeModel, retainerAmount: 10000, shortlistAmount: 15000, completionAmount: 25000 },
  })
  assert.equal(validateFinanceWorkspace(workspace(record, contract)), '')
  const wrongAmount = { ...record, milestoneAmount: 9000, lineItems: [{ description: 'Initial Retainer milestone', amount: 9000 }], subtotal: 9000, amount: 9000 }
  assert.match(validateFinanceWorkspace(workspace(wrongAmount, contract)), /differs from the agreement schedule/)
})

test('requires a documented exception for an unpriced retained-search milestone', () => {
  const contract = agreement({ feeModel: 'Retained search', feeRate: 0 })
  const record = invoice({
    agreementId: contract.id,
    billingModel: 'Retained Search',
    agreementTermsSnapshot: { feeModel: contract.feeModel, retainerAmount: 0, shortlistAmount: 0, completionAmount: 0 },
    milestone: 'Custom research milestone',
    milestoneDate: '2026-11-20',
    milestoneAmount: 12000,
    candidateIds: [],
    candidateNames: [],
    candidate: '',
    lineItems: [{ description: 'Custom research milestone', amount: 12000 }],
    subtotal: 12000,
    amount: 12000,
  })
  assert.match(validateFinanceWorkspace(workspace(record, contract)), /not priced in the agreement/)
  assert.equal(validateFinanceWorkspace(workspace({ ...record, manualAdjustmentReason: 'Custom milestone approved by client' }, contract)), '')
})

test('validates contract-staffing period, quantity, unit and agreed rate', () => {
  const contract = agreement({ feeModel: 'Contract staffing', feeRate: 0, staffingRate: 1500, staffingUnit: 'Days' })
  const record = invoice({
    agreementId: contract.id,
    billingModel: 'Contract Staffing',
    candidateIds: [],
    candidateNames: [],
    candidate: '',
    billingPeriodStart: '2026-11-01',
    billingPeriodEnd: '2026-11-30',
    staffingQuantity: 20,
    staffingUnit: 'Days',
    staffingRate: 1500,
    lineItems: [{ description: 'Contract staffing November 2026', amount: 30000, quantity: 20, unit: 'Days', unitRate: 1500 }],
    subtotal: 30000,
    amount: 30000,
    agreementTermsSnapshot: { feeModel: contract.feeModel, staffingRate: 1500, staffingUnit: 'Days' },
  })
  assert.equal(validateFinanceWorkspace(workspace(record, contract)), '')
  assert.match(validateFinanceWorkspace(workspace({ ...record, billingPeriodEnd: '2026-10-31' }, contract)), /period end cannot be before/)
  assert.match(validateFinanceWorkspace(workspace({ ...record, staffingRate: 1600, lineItems: [{ description: 'Contract staffing November 2026', amount: 32000 }], subtotal: 32000, amount: 32000 }, contract)), /differs from the agreement/)
})

test('rejects forged agreement term snapshots', () => {
  const contract = agreement()
  const record = invoice({
    agreementId: contract.id,
    billingModel: 'Placement Fee',
    agreementTermsSnapshot: { feeModel: contract.feeModel, feeRate: 99 },
  })
  assert.match(validateFinanceWorkspace(workspace(record, contract, [placement()])), /snapshot no longer matches/)
})


test('allows an existing invoice to retain its captured terms after the agreement expires', () => {
  const activeContract = agreement()
  const captured = { feeModel: activeContract.feeModel, feeRate: activeContract.feeRate, startDate: activeContract.startDate, endDate: activeContract.endDate }
  const existing = invoice({
    agreementId: activeContract.id,
    billingModel: 'Placement Fee',
    status: 'Sent',
    issued: '2026-11-20',
    agreementTermsSnapshot: captured,
  })
  const updated = { ...existing, status: 'Paid' }
  const previousWorkspace = workspace(existing, activeContract, [placement()])
  const nextWorkspace = workspace(updated, agreement({ status: 'Expired', feeRate: 12 }), [placement()])
  assert.equal(validateFinanceWorkspace(nextWorkspace, previousWorkspace), '')
})

test('does not allow changing a captured agreement snapshot during invoice edits', () => {
  const contract = agreement()
  const captured = { feeModel: contract.feeModel, feeRate: contract.feeRate, startDate: contract.startDate, endDate: contract.endDate }
  const existing = invoice({ agreementId: contract.id, billingModel: 'Placement Fee', agreementTermsSnapshot: captured })
  const changed = { ...existing, agreementTermsSnapshot: { ...captured, feeRate: 12 } }
  assert.match(validateFinanceWorkspace(workspace(changed, contract, [placement()]), workspace(existing, contract, [placement()])), /snapshot cannot be changed/)
})


test('manual placement invoices still require a joined candidate placement', () => {
  const record = invoice({ billingModel: 'Placement Fee' })
  assert.equal(validateFinanceWorkspace(workspace(record, null, [placement()])), '')
  assert.match(validateFinanceWorkspace(workspace(record, null, [placement({ status: 'Offer Extended' })])), /Joined placement/)
})


test('caps retained-search milestone invoices at the agreement value unless an exception is documented', () => {
  const contract = agreement({
    feeModel: 'Retained search',
    feeRate: 0,
    retainerAmount: 10000,
    shortlistAmount: 15000,
    completionAmount: 25000,
    value: 20000,
  })
  const previous = invoice({
    id: 'invoice-prior',
    invoice: 'INV-PRIOR',
    agreementId: contract.id,
    billingModel: 'Retained Search',
    status: 'Sent',
    milestone: 'Initial Retainer',
    milestoneDate: '2026-10-20',
    milestoneAmount: 10000,
    lineItems: [{ description: 'Initial Retainer milestone', amount: 10000 }],
    subtotal: 10000,
    amount: 10000,
    agreementTermsSnapshot: { feeModel: contract.feeModel, retainerAmount: 10000, shortlistAmount: 15000, completionAmount: 25000, value: 20000 },
  })
  const current = invoice({
    id: 'invoice-current',
    invoice: 'INV-CURRENT',
    agreementId: contract.id,
    billingModel: 'Retained Search',
    milestone: 'Shortlist',
    milestoneDate: '2026-11-20',
    milestoneAmount: 15000,
    candidateIds: [],
    candidateNames: [],
    candidate: '',
    lineItems: [{ description: 'Shortlist milestone', amount: 15000 }],
    subtotal: 15000,
    amount: 15000,
    agreementTermsSnapshot: { feeModel: contract.feeModel, retainerAmount: 10000, shortlistAmount: 15000, completionAmount: 25000, value: 20000 },
  })
  const previousWorkspace = workspace(previous, contract)
  assert.match(validateFinanceWorkspace(workspace(current, contract, [], [candidate], [previous]), previousWorkspace), /exceed the agreement value/)
  assert.equal(validateFinanceWorkspace(workspace({ ...current, manualAdjustmentReason: 'Approved contract value exception' }, contract, [], [candidate], [previous]), previousWorkspace), '')
})


test('invoice cannot change its captured agreement version after linking', () => {
  const contract = agreement({ versions: [{ version: 2, terms: { feeRate: 10, status: 'Active' } }] })
  const captured = { feeModel: contract.feeModel, feeRate: contract.feeRate, startDate: contract.startDate, endDate: contract.endDate }
  const existing = invoice({ agreementId: contract.id, agreementVersion: 1, billingModel: 'Placement Fee', agreementTermsSnapshot: captured })
  const changed = { ...existing, agreementVersion: 2 }
  assert.match(validateFinanceWorkspace(workspace(changed, contract, [placement()]), workspace(existing, contract, [placement()])), /version cannot be changed/)
})

test('new invoice agreement version must match the current approved terms version', () => {
  const contract = agreement({ versions: [{ version: 2, terms: { feeRate: 10, status: 'Active' } }] })
  const captured = { feeModel: contract.feeModel, feeRate: contract.feeRate, startDate: contract.startDate, endDate: contract.endDate }
  const wrong = invoice({ agreementId: contract.id, agreementVersion: 1, billingModel: 'Placement Fee', agreementTermsSnapshot: captured })
  const correct = { ...wrong, agreementVersion: 2 }
  assert.match(validateFinanceWorkspace(workspace(wrong, contract, [placement()])), /does not match the current approved agreement version/)
  assert.equal(validateFinanceWorkspace(workspace(correct, contract, [placement()])), '')
})


test('new agreement-linked invoices require a stable tenant client ID even when company text matches', () => {
  const contract = agreement()
  const record = invoice({ clientId: '', agreementId: contract.id, billingModel: 'Placement Fee', agreementTermsSnapshot: { feeModel: contract.feeModel, feeRate: contract.feeRate } })
  assert.match(validateFinanceWorkspace(workspace(record, contract, [placement()])), /same tenant client ID/)
})

test('legacy invoice with the same agreement can retain its captured company snapshot during migration', () => {
  const contract = agreement({ clientId: '' })
  const existing = invoice({ clientId: '', agreementId: contract.id, billingModel: 'Placement Fee', agreementTermsSnapshot: { feeModel: contract.feeModel, feeRate: contract.feeRate } })
  const updated = { ...existing, status: 'Paid' }
  assert.equal(validateFinanceWorkspace(workspace(updated, contract, [placement()]), workspace(existing, contract, [placement()])), '')
})


test('new agreement-linked invoice may omit browser snapshot because the server stamps it', () => {
  const contract = agreement()
  const record = invoice({ agreementId: contract.id, billingModel: 'Placement Fee', agreementTermsSnapshot: undefined })
  assert.equal(validateFinanceWorkspace(workspace(record, contract, [placement()])), '')
})
