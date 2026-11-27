import test from 'node:test'
import assert from 'node:assert/strict'
import { roleCanApproveAgreements, userCanApproveAgreements } from './agreementPermissions.js'
import { applyAgreementAudit, applyRequirementAgreementSnapshots, validateAgreementWorkspace } from './agreementRegistryValidation.js'

const client = { id: 'client-1', company: 'Northstar', billingAddress: '12 Main Road', gstin: '27ABCDE1234F1Z5' }
const agreement = (overrides = {}) => ({
  id: 'agreement-1',
  recordCode: 'AGR-001',
  agreement: 'Recruitment Services Agreement',
  client: 'Northstar',
  clientId: 'client-1',
  type: 'Contingency',
  feeModel: 'Contingency percentage',
  feeRate: 10,
  fixedFee: 0,
  retainerAmount: 0,
  shortlistAmount: 0,
  completionAmount: 0,
  staffingRate: 0,
  staffingUnit: '',
  paymentTerms: 'Net 30 days',
  replacementDays: 90,
  noticePeriod: '30 days',
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  value: 100000,
  currency: 'INR',
  status: 'Draft',
  approvalHistory: [],
  versions: [],
  ...overrides,
})
const workspace = (rows, extra = {}) => ({
  clients: [client],
  requirements: [],
  workspaceData: { Agreements: rows, Invoices: [], ...extra },
})
const actor = { id: 'user-1', name: 'Agency Owner', isOwner: true, roleId: 'owner' }
const ownerRole = { id: 'owner', builtIn: true }

test('default agreement approval is restricted to owner and super admin roles', () => {
  assert.equal(roleCanApproveAgreements({ id: 'owner', builtIn: true, canEdit: true, modules: ['Agreements'] }), true)
  assert.equal(roleCanApproveAgreements({ id: 'super-admin', builtIn: true, canEdit: true, modules: ['Agreements'] }), true)
  assert.equal(roleCanApproveAgreements({ id: 'account-manager', builtIn: true }), false)
  assert.equal(roleCanApproveAgreements({ id: 'custom', builtIn: false }), false)
  assert.equal(roleCanApproveAgreements({ id: 'account-manager', builtIn: true, canApproveAgreements: true, canEdit: true, modules: ['Agreements'] }), true)
  assert.equal(roleCanApproveAgreements({ id: 'owner', builtIn: true, canApproveAgreements: true, canEdit: false, modules: ['Agreements'] }), false)
  assert.equal(roleCanApproveAgreements({ id: 'super-admin', builtIn: true, canApproveAgreements: false }), false)
  assert.equal(userCanApproveAgreements({ isOwner: true }, null), true)
})

test('accepts a valid Draft agreement linked to a tenant client', () => {
  assert.equal(validateAgreementWorkspace(workspace([agreement()])), '')
})

test('requires explicit client ID mapping and never accepts a free-text client only', () => {
  assert.match(validateAgreementWorkspace(workspace([agreement({ clientId: '' })])), /existing client by client ID/)
  assert.match(validateAgreementWorkspace(workspace([agreement({ clientId: 'client-other' })])), /existing client by client ID/)
})

test('allows an untouched legacy agreement to remain pending manual client mapping', () => {
  const legacy = agreement({ clientId: '', feeModel: '', type: '', paymentTerms: '', startDate: '', endDate: '', versions: undefined, approvalHistory: undefined })
  const current = workspace([legacy])
  assert.equal(validateAgreementWorkspace(current, current), '')
  assert.match(validateAgreementWorkspace(workspace([{ ...legacy, paymentTerms: 'Net 30' }]), current), /existing client by client ID/)
})

test('rejects invalid fee models, precision, rates, dates and replacement periods', () => {
  assert.match(validateAgreementWorkspace(workspace([agreement({ feeModel: 'Unknown' })])), /fee model is invalid/)
  assert.match(validateAgreementWorkspace(workspace([agreement({ feeRate: 10.125 })])), /at most two decimal places/)
  assert.match(validateAgreementWorkspace(workspace([agreement({ startDate: '2026-02-30' })])), /valid calendar date/)
  assert.match(validateAgreementWorkspace(workspace([agreement({ startDate: '2026-12-31', endDate: '2026-01-01' })])), /cannot be before/)
  assert.match(validateAgreementWorkspace(workspace([agreement({ replacementDays: 90.5 })])), /whole number/)
})

test('requires new agreements to begin in Draft', () => {
  assert.match(validateAgreementWorkspace(workspace([agreement({ status: 'Active' })])), /must start in Draft/)
  assert.match(validateAgreementWorkspace(workspace([agreement({ status: 'Pending' })])), /must start in Draft/)
})

test('requires approval permission for Pending to Active', () => {
  const previous = workspace([agreement({ status: 'Pending' })])
  const next = workspace([agreement({ status: 'Active', approvedAt: '2026-11-27T00:00:00.000Z', approvedBy: 'Editor' })])
  assert.match(validateAgreementWorkspace(next, previous, { id: 'editor-1' }, { id: 'account-manager', builtIn: true }), /cannot approve agreements/)
  assert.equal(validateAgreementWorkspace(next, previous, actor, ownerRole), '')
})

test('server stamps approval and version metadata instead of trusting browser values', () => {
  const previous = workspace([agreement({ status: 'Pending', versions: [{ version: 1, savedAt: '2026-11-20T00:00:00.000Z', savedBy: 'Old', savedById: 'old-user', terms: { status: 'Pending' } }] })])
  const incoming = workspace([agreement({ status: 'Active', approvedAt: 'forged', approvedBy: 'Forged', approvalHistory: [{ status: 'Approved', at: 'forged', by: 'Forged' }], versions: [{ version: 999, savedBy: 'Forged', terms: {} }] })])
  const result = applyAgreementAudit(incoming, previous, actor, { at: '2026-11-27T00:00:00.000Z', createId: (() => { let n = 0; return () => 'event-' + (++n) })() })
  const saved = result.workspaceData.Agreements[0]
  assert.equal(saved.approvedAt, '2026-11-27T00:00:00.000Z')
  assert.equal(saved.approvedBy, 'Agency Owner')
  assert.equal(saved.approvedById, 'user-1')
  assert.equal(saved.approvalHistory.at(-1).status, 'Approved')
  assert.equal(saved.approvalHistory.at(-1).by, 'Agency Owner')
  assert.equal(saved.versions.at(-1).version, 2)
  assert.equal(saved.versions.at(-1).savedById, 'user-1')
})

test('material edits to Active agreements create a new Pending version and clear old approval', () => {
  const current = workspace([agreement({
    status: 'Active', approvedAt: '2026-11-01T00:00:00.000Z', approvedBy: 'Owner', approvedById: 'owner-1',
    versions: [{ version: 1, savedAt: '2026-11-01T00:00:00.000Z', savedBy: 'Owner', savedById: 'owner-1', terms: { feeRate: 10, status: 'Active' } }],
  })])
  const next = workspace([agreement({
    status: 'Active', feeRate: 12, approvedAt: 'forged', approvedBy: 'Forged',
    versions: [{ version: 999, savedBy: 'Forged', terms: {} }],
  })])
  assert.equal(validateAgreementWorkspace(next, current, actor, ownerRole), '')
  const saved = applyAgreementAudit(next, current, actor, { at: '2026-11-27T00:00:00.000Z', createId: () => 'event-2' }).workspaceData.Agreements[0]
  assert.equal(saved.status, 'Pending')
  assert.equal(saved.approvedAt, '')
  assert.equal(saved.approvedBy, '')
  assert.equal(saved.versions.at(-1).version, 2)
  assert.equal(saved.approvalHistory.at(-1).status, 'Revision submitted')
})

test('agreement client mapping cannot be reassigned after it is established', () => {
  const current = workspace([agreement()])
  const next = { ...workspace([agreement({ clientId: 'client-2' })]), clients: [client, { id: 'client-2', company: 'Other Client' }] }
  assert.match(validateAgreementWorkspace(next, current), /cannot be reassigned/)
})

test('agreements cannot be deleted and expired terms cannot be edited', () => {
  const current = workspace([agreement()])
  assert.match(validateAgreementWorkspace(workspace([]), current), /cannot be deleted/)
  const expired = workspace([agreement({ status: 'Expired' })])
  assert.match(validateAgreementWorkspace(workspace([agreement({ status: 'Expired', feeRate: 12 })]), expired), /Expired agreement terms are immutable/)
})

test('untouched existing history is preserved even when the client sends forged history arrays', () => {
  const current = workspace([agreement({
    approvalHistory: [{ id: 'event-1', status: 'Submitted', at: '2026-11-20T00:00:00.000Z', by: 'Owner', actorId: 'owner-1' }],
    versions: [{ version: 1, savedAt: '2026-11-20T00:00:00.000Z', savedBy: 'Owner', savedById: 'owner-1', terms: { feeRate: 10 } }],
  })])
  const forged = workspace([agreement({
    approvalHistory: [{ id: 'event-1', status: 'Approved', at: 'forged', by: 'Attacker' }],
    versions: [{ version: 1, savedBy: 'Attacker', terms: { feeRate: 99 } }],
  })])
  const saved = applyAgreementAudit(forged, current, actor, { at: '2026-11-27T00:00:00.000Z', createId: () => 'new-event' }).workspaceData.Agreements[0]
  assert.deepEqual(saved.approvalHistory, current.workspaceData.Agreements[0].approvalHistory)
  assert.deepEqual(saved.versions, current.workspaceData.Agreements[0].versions)
})

test('new requirements can link only to an Active agreement for the same client and receive a server snapshot', () => {
  const active = agreement({ status: 'Active', approvedAt: '2026-11-20T00:00:00.000Z', approvedBy: 'Owner', approvedById: 'owner-1', versions: [{ version: 3, savedAt: '2026-11-20T00:00:00.000Z', savedBy: 'Owner', savedById: 'owner-1', terms: { feeRate: 10, status: 'Active' } }] })
  const previous = { ...workspace([active]), requirements: [] }
  const next = { ...workspace([active]), requirements: [{ id: 'req-1', clientId: 'client-1', client: 'Northstar', agreementId: 'agreement-1', role: 'Recruiter' }] }
  assert.equal(validateAgreementWorkspace(next, previous), '')
  const saved = applyRequirementAgreementSnapshots(next, null, actor, { at: '2026-11-27T00:00:00.000Z' }).requirements[0]
  assert.equal(saved.agreementVersion, 3)
  assert.equal(saved.agreementName, 'Recruitment Services Agreement')
  assert.equal(saved.agreementSnapshot.feeRate, 10)
  assert.equal(saved.agreementLinkedById, 'user-1')
  assert.equal(saved.agreementLinkedAt, '2026-11-27T00:00:00.000Z')
})

test('new requirement links reject Pending agreements and cross-client references', () => {
  const pending = agreement({ status: 'Pending' })
  const pendingRequirement = { id: 'req-1', clientId: 'client-1', agreementId: 'agreement-1' }
  const previousPending = { ...workspace([pending]), requirements: [] }
  assert.match(validateAgreementWorkspace({ ...workspace([pending]), requirements: [pendingRequirement] }, previousPending), /Active, approved/)
  const active = agreement({ status: 'Active', approvedAt: '2026-11-20T00:00:00.000Z', approvedBy: 'Owner' })
  const previousActive = { ...workspace([active]), requirements: [] }
  const crossClient = { ...workspace([active]), requirements: [{ ...pendingRequirement, clientId: 'client-2' }] }
  assert.match(validateAgreementWorkspace(crossClient, previousActive), /same tenant client ID/)
})

test('existing requirement keeps its original agreement version when the agreement is revised', () => {
  const active = agreement({ status: 'Active', approvedAt: '2026-11-20T00:00:00.000Z', approvedBy: 'Owner', approvedById: 'owner-1' })
  const snapshot = { feeRate: 10, status: 'Active' }
  const previous = { ...workspace([active]), requirements: [{ id: 'req-1', clientId: 'client-1', agreementId: 'agreement-1', agreementVersion: 1, agreementSnapshot: snapshot, agreementLinkedAt: '2026-11-20T00:00:00.000Z', agreementLinkedBy: 'Owner', agreementLinkedById: 'owner-1' }] }
  const revised = agreement({ status: 'Pending', feeRate: 12 })
  const next = { ...workspace([revised]), requirements: [{ ...previous.requirements[0], role: 'Senior Recruiter' }] }
  assert.equal(validateAgreementWorkspace(next, previous), '')
  const saved = applyRequirementAgreementSnapshots(next, previous, actor).requirements[0]
  assert.equal(saved.agreementVersion, 1)
  assert.deepEqual(saved.agreementSnapshot, snapshot)
})

test('a requirement cannot unlink or reassign an established agreement', () => {
  const active = agreement({ status: 'Active', approvedAt: '2026-11-20T00:00:00.000Z', approvedBy: 'Owner' })
  const previous = { ...workspace([active]), requirements: [{ id: 'req-1', clientId: 'client-1', agreementId: 'agreement-1' }] }
  assert.match(validateAgreementWorkspace({ ...workspace([active]), requirements: [{ id: 'req-1', clientId: 'client-1', agreementId: '' }] }, previous), /cannot silently remove/)
  assert.match(validateAgreementWorkspace({ ...workspace([active]), clients: [client, { id: 'client-2', company: 'Other Client' }], requirements: [{ id: 'req-1', clientId: 'client-2', agreementId: 'agreement-1' }] }, previous), /cannot be reassigned/)
})

test('legacy requirement links without a snapshot cannot accept browser-forged version metadata', () => {
  const pending = agreement({ status: 'Pending' })
  const previous = { ...workspace([pending]), requirements: [{ id: 'req-1', clientId: 'client-1', agreementId: 'agreement-1' }] }
  const forged = { ...workspace([pending]), requirements: [{ id: 'req-1', clientId: 'client-1', agreementId: 'agreement-1', agreementVersion: 999, agreementSnapshot: { feeRate: 99 }, agreementLinkedBy: 'Attacker' }] }
  const saved = applyRequirementAgreementSnapshots(forged, previous, actor).requirements[0]
  assert.equal(saved.agreementVersion, null)
  assert.equal(saved.agreementSnapshot, null)
  assert.equal(saved.agreementLinkedBy, '')
  assert.equal(saved.agreementLinkedById, '')
})


test('new requirement links use the immutable version terms rather than mutable current agreement status', () => {
  const agreementRecord = agreement({
    status: 'Active',
    versions: [{ version: 1, terms: { clientId: 'client-1', currency: 'INR', paymentTerms: 'Net 30', status: 'Pending' } }],
  })
  const input = {
    clients: [client],
    requirements: [{ id: 'req-version-1', clientId: 'client-1', agreementId: 'agreement-1' }],
    workspaceData: { Agreements: [agreementRecord] },
  }
  const saved = applyRequirementAgreementSnapshots(input, null, { id: 'actor-1' }, { at: '2026-11-27T00:00:00.000Z' })
  assert.equal(saved.requirements[0].agreementVersion, 1)
  assert.deepEqual(saved.requirements[0].agreementSnapshot, agreementRecord.versions[0].terms)
  assert.equal(saved.requirements[0].agreementSnapshot.status, 'Pending')
})

test('new requirement links select the highest immutable agreement version', () => {
  const termsV1 = { clientId: 'client-1', currency: 'INR', paymentTerms: 'Net 30', feeRate: 8.33 }
  const termsV2 = { clientId: 'client-1', currency: 'INR', paymentTerms: 'Net 45', feeRate: 9.5 }
  const agreementRecord = agreement({
    status: 'Active',
    paymentTerms: 'Net 45',
    feeRate: 9.5,
    versions: [{ version: 1, terms: termsV1 }, { version: 2, terms: termsV2 }],
  })
  const input = {
    clients: [client],
    requirements: [{ id: 'req-version-2', clientId: 'client-1', agreementId: 'agreement-1' }],
    workspaceData: { Agreements: [agreementRecord] },
  }
  const saved = applyRequirementAgreementSnapshots(input, null, { id: 'actor-1' })
  assert.equal(saved.requirements[0].agreementVersion, 2)
  assert.deepEqual(saved.requirements[0].agreementSnapshot, termsV2)
})


test('unchanged legacy agreement links do not acquire invented version or audit metadata', () => {
  const legacyRequirement = { id: 'req-legacy-link', clientId: 'client-1', agreementId: 'agreement-1', role: 'Analyst', status: 'Active' }
  const previous = { clients: [client], requirements: [legacyRequirement], workspaceData: { Agreements: [agreement] } }
  const next = { clients: [client], requirements: [{ ...legacyRequirement, agreementVersion: 99, agreementSnapshot: { forged: true }, agreementLinkedById: 'attacker' }], workspaceData: { Agreements: [agreement] } }
  const saved = applyRequirementAgreementSnapshots(next, previous, { id: 'actor-1' })
  assert.equal(Object.prototype.hasOwnProperty.call(saved.requirements[0], 'agreementVersion'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(saved.requirements[0], 'agreementSnapshot'), false)
  assert.equal(Object.prototype.hasOwnProperty.call(saved.requirements[0], 'agreementLinkedById'), false)
})
