import test from 'node:test'
import assert from 'node:assert/strict'
import { applyRequirementAudit, validateRequirementWorkspace } from './requirementRegistryValidation.js'

const client = { id: 'client-1', company: 'Acme India', status: 'Active' }
const recruiter = { id: 'recruiter-1', name: 'Asha Recruiter', status: 'Active' }
const agreement = { id: 'agreement-1', clientId: 'client-1', agreement: 'MSA Acme', status: 'Active', paymentTerms: 'Net 30', currency: 'INR', versions: [{ version: 1 }] }
function requirement(overrides = {}) {
  return { id: 'requirement-1', recordCode: 'REQ-001', role: 'Senior Recruiter', client: 'Acme India', clientId: 'client-1',
    status: 'Active', priority: 'High', location: 'Delhi NCR', openings: 2, skills: ['Recruitment','Sourcing'],
    minExperience: 2, maxExperience: 6, salaryMin: 500000, salaryMax: 900000, billingTerms: '',
    tatDays: 30, dueDate: '2026-12-15', description: 'Build the hiring team.',
    recruiter: 'Asha Recruiter', recruiterId: 'recruiter-1', accountManager: 'Asha Recruiter', accountManagerId: 'recruiter-1', ...overrides }
}
function workspace(requirements = [requirement()], agreements = []) {
  return { clients: [client], requirements, workspaceData: { Agreements: agreements, Recruiters: [recruiter] } }
}

test('new requirement creator/updater attribution and client snapshot are server-owned', () => {
  const input = workspace([requirement({ createdBy: 'forged', updatedBy: 'forged', createdAt: '2000-01-01' })])
  const saved = applyRequirementAudit(input, null, { id: 'actor-1' }, { at: '2026-11-27T00:00:00.000Z' })
  assert.equal(saved.requirements[0].createdBy, 'actor-1')
  assert.equal(saved.requirements[0].updatedBy, 'actor-1')
  assert.equal(saved.requirements[0].client, 'Acme India')
})

test('unchanged records cannot forge audit attribution', () => {
  const current = applyRequirementAudit(workspace(), null, { id: 'actor-1' }, { at: '2026-11-27T00:00:00.000Z' })
  const forged = { ...current.requirements[0], updatedBy: 'attacker', updatedAt: '2099-01-01T00:00:00.000Z' }
  const saved = applyRequirementAudit(workspace([forged]), current, { id: 'actor-2' }, { at: '2026-11-27T00:01:00.000Z' })
  assert.equal(saved.requirements[0].updatedBy, 'actor-1')
  assert.equal(saved.requirements[0].updatedAt, '2026-11-27T00:00:00.000Z')
})

test('valid unlinked requirement is accepted with a stable client ID', () => {
  const next = applyRequirementAudit(workspace(), null, { id: 'actor-1' })
  assert.equal(validateRequirementWorkspace(next), '')
})

test('agreement-linked requirement requires same-client version snapshot and link attribution', () => {
  const linked = requirement({ agreementId: 'agreement-1', agreementName: 'MSA Acme', agreementVersion: 1,
    agreementSnapshot: { clientId: 'client-1', paymentTerms: 'Net 30', currency: 'INR' },
    agreementLinkedAt: '2026-11-27T00:00:00.000Z', agreementLinkedById: 'actor-1', billingTerms: 'Net 30', currency: 'INR' })
  assert.equal(validateRequirementWorkspace(workspace([linked], [agreement])), '')
})

test('agreement version and terms snapshot cannot be changed after linkage', () => {
  const linked = requirement({ agreementId: 'agreement-1', agreementName: 'MSA Acme', agreementVersion: 1,
    agreementSnapshot: { clientId: 'client-1', paymentTerms: 'Net 30', currency: 'INR' },
    agreementLinkedAt: '2026-11-27T00:00:00.000Z', agreementLinkedById: 'actor-1', billingTerms: 'Net 30', currency: 'INR' })
  const current = workspace([linked], [agreement])
  assert.match(validateRequirementWorkspace(workspace([{ ...linked, agreementVersion: 2 }], [agreement]), current), /version and terms snapshot are immutable/)
})

test('unknown and cross-client relationships are rejected', () => {
  assert.match(validateRequirementWorkspace(workspace([requirement({ clientId: 'missing' })])), /existing tenant client/)
  const wrong = { ...agreement, clientId: 'another-client' }
  const linked = requirement({ agreementId: 'agreement-1', agreementVersion: 1, agreementSnapshot: { paymentTerms: 'Net 30', currency: 'INR' },
    agreementLinkedAt: '2026-11-27T00:00:00.000Z', agreementLinkedById: 'actor-1', billingTerms: 'Net 30' })
  assert.match(validateRequirementWorkspace(workspace([linked], [wrong])), /same tenant client ID/)
})

test('duplicate requirement IDs and case-insensitive codes are rejected', () => {
  assert.match(validateRequirementWorkspace(workspace([requirement(), requirement({ id: 'requirement-2' })])), /codes must be unique/)
  assert.match(validateRequirementWorkspace(workspace([requirement(), requirement({ id: 'requirement-1' })])), /IDs must be present/)
})

test('salary, experience, openings, dates and skills are validated', () => {
  assert.match(validateRequirementWorkspace(workspace([requirement({ salaryMin: 900000, salaryMax: 500000 })])), /Maximum salary/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ minExperience: 8, maxExperience: 4 })])), /Maximum experience/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ openings: 0 })])), /openings/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ dueDate: '2026-02-30' })])), /valid calendar date/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ skills: ['Recruitment','recruitment'] })])), /duplicates/)
})

test('new requirements start Active and status/priority values are allowlisted', () => {
  assert.match(validateRequirementWorkspace(workspace([requirement({ status: 'Closed' })])), /start in Active/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ priority: 'Urgent' })])), /priority/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ status: 'Unknown' })])), /status is invalid/)
})

test('terminal records cannot reopen and invalid status jumps are rejected', () => {
  assert.match(validateRequirementWorkspace(workspace([requirement({ status: 'Active' })]), workspace([requirement({ status: 'Filled' })])), /cannot be reopened/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ status: 'Active' })]), workspace([requirement({ status: 'In Progress' })])), /transition is not permitted/)
  assert.equal(validateRequirementWorkspace(workspace([requirement({ status: 'Closed' })])), '')
})

test('requirement code/client/agreement attribution and deletion are protected', () => {
  const current = workspace()
  assert.match(validateRequirementWorkspace(workspace([]), current), /cannot be deleted/)
  assert.match(validateRequirementWorkspace(workspace([requirement({ recordCode: 'REQ-002' })]), current), /code cannot be changed/)
  const linked = requirement({ agreementId: 'agreement-1', agreementVersion: 1,
    agreementSnapshot: { paymentTerms: 'Net 30', currency: 'INR' }, agreementLinkedAt: '2026-11-27T00:00:00.000Z',
    agreementLinkedById: 'actor-1', billingTerms: 'Net 30' })
  assert.match(validateRequirementWorkspace(workspace([requirement()], [agreement]), workspace([linked], [agreement])), /cannot silently remove/)
})

test('recruiter attribution must resolve inside the tenant', () => {
  assert.match(validateRequirementWorkspace(workspace([requirement({ recruiterId: 'foreign-recruiter' })])), /must resolve to a recruiter/)
})


test('unchanged legacy requirements without stable client or agreement attribution do not rewrite unrelated workspace state', () => {
  const legacy = requirement({ clientId: '', agreementId: 'agreement-1', agreementVersion: null, agreementSnapshot: null,
    agreementLinkedAt: '', agreementLinkedById: '', createdAt: undefined, createdBy: undefined, updatedAt: undefined, updatedBy: undefined })
  const current = workspace([legacy], [agreement])
  const unchanged = applyRequirementAudit(workspace([{ ...legacy, updatedBy: 'forged' }], [agreement]), current, { id: 'actor-2' })
  assert.equal(validateRequirementWorkspace(unchanged, current), '')
  assert.equal(unchanged.requirements[0].updatedBy, undefined)
  const edited = applyRequirementAudit(workspace([{ ...legacy, description: 'changed' }], [agreement]), current, { id: 'actor-2' })
  assert.match(validateRequirementWorkspace(edited, current), /existing tenant client/)
})


test('an existing unlinked requirement may receive one server-stamped link to an Active same-client agreement', () => {
  const current = workspace([requirement()])
  const linked = requirement({ agreementId: 'agreement-1', agreementName: 'MSA Acme', agreementVersion: 1,
    agreementSnapshot: { clientId: 'client-1', paymentTerms: 'Net 30', currency: 'INR' },
    agreementLinkedAt: '2026-11-27T00:00:00.000Z', agreementLinkedById: 'actor-2',
    billingTerms: 'Net 30', currency: 'INR' })
  assert.equal(validateRequirementWorkspace(workspace([linked], [agreement]), current), '')
})

test('unlinked requirements cannot carry forged agreement names or version metadata', () => {
  assert.match(validateRequirementWorkspace(workspace([requirement({ agreementName: 'Forged MSA' })])), /cannot carry agreement linkage metadata/)
})


test('legacy Active agreements without a workspace version array use the registry migration version 1 snapshot', () => {
  const legacyAgreement = { ...agreement, versions: [] }
  const linked = requirement({ agreementId: 'agreement-1', agreementName: 'MSA Acme', agreementVersion: 1,
    agreementSnapshot: { clientId: 'client-1', paymentTerms: 'Net 30', currency: 'INR' },
    agreementLinkedAt: '2026-11-27T00:00:00.000Z', agreementLinkedById: 'actor-1', billingTerms: 'Net 30', currency: 'INR' })
  assert.equal(validateRequirementWorkspace(workspace([linked], [legacyAgreement])), '')
})


test('a missing legacy requirement array normalizes to empty, while prior rows cannot be silently removed', () => {
  const empty = applyRequirementAudit({ clients: [client], workspaceData: { Agreements: [], Recruiters: [] } }, null, { id: 'actor-1' })
  assert.deepEqual(empty.requirements, [])
  const current = workspace()
  const next = applyRequirementAudit({ clients: [client], workspaceData: { Agreements: [], Recruiters: [] } }, current, { id: 'actor-1' })
  assert.match(validateRequirementWorkspace(next, current), /cannot be deleted/)
})


test('editing a legacy requirement without creator metadata does not invent its creation timestamp', () => {
  const legacy = requirement({ createdAt: undefined, createdBy: undefined, updatedAt: undefined, updatedBy: undefined })
  const current = workspace([legacy])
  const edited = applyRequirementAudit(workspace([{ ...legacy, description: 'Updated description' }]), current, { id: 'actor-2' }, { at: '2026-11-27T00:02:00.000Z' })
  assert.equal(edited.requirements[0].createdAt, undefined)
  assert.equal(edited.requirements[0].createdBy, undefined)
  assert.equal(edited.requirements[0].updatedAt, '2026-11-27T00:02:00.000Z')
  assert.equal(edited.requirements[0].updatedBy, 'actor-2')
})
