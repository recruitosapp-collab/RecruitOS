import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyReplacementGuaranteeLifecycle } from './replacementGuarantees.js'

const actor = { id: 'owner-1', name: 'Agency Owner', isOwner: true }
const recruiter = { id: 'recruiter-1', name: 'Recruiter One', isOwner: false }
const candidate = { id: 'candidate-1', name: 'Asha Rao' }
const client = { id: 'client-1', company: 'Northstar' }
const requirement = { id: 'requirement-1', role: 'Sales Manager', clientId: 'client-1', client: 'Northstar' }
const placement = (overrides = {}) => ({
  id: 'placement-1',
  candidateId: candidate.id,
  candidate: candidate.name,
  clientId: client.id,
  client: client.company,
  requirementId: requirement.id,
  role: requirement.role,
  joiningDate: '2026-01-01',
  guaranteeDays: 90,
  guaranteeUntil: '2026-04-01',
  status: 'Joined',
  replacementCaseStatus: 'Not applicable',
  replacementReason: '',
  requestedResolution: '',
  resolutionNotes: '',
  replacementNotes: '',
  ...overrides,
})
const workspace = (placements = [placement()]) => ({
  clients: [client],
  candidates: [candidate],
  requirements: [requirement],
  workspaceData: { Placements: placements },
})
const run = (next, previous = workspace(), user = actor, options = {}) => applyReplacementGuaranteeLifecycle(
  next,
  previous,
  user,
  { today: '2026-02-01', at: '2026-02-01T10:00:00.000Z', idFactory: (() => { let id = 0; return () => 'event-' + (++id) })(), ...options },
)

test('derives the guarantee end date for a newly joined placement', () => {
  const next = workspace([placement({ guaranteeUntil: '' })])
  const result = run(next, workspace([]))
  assert.equal(result.ok, true)
  assert.equal(result.workspace.workspaceData.Placements[0].guaranteeUntil, '2026-04-01')
})

test('backfills a missing guarantee end date when a legacy joined placement is updated', () => {
  const previousPlacement = placement({ guaranteeUntil: '' })
  const nextPlacement = { ...previousPlacement, fee: 25000 }
  const result = run(workspace([nextPlacement]), workspace([previousPlacement]))
  assert.equal(result.ok, true)
  assert.equal(result.workspace.workspaceData.Placements[0].guaranteeUntil, '2026-04-01')
})

test('opens a claim within the guarantee window and stamps server audit fields', () => {
  const next = workspace([placement({
    replacementCaseStatus: 'Reported',
    replacementReportedAt: '1999-01-01',
    replacementReason: 'Candidate resigned shortly after joining.',
    requestedResolution: 'Replacement candidate',
    replacementCaseHistory: [{ id: 'forged', actorId: 'attacker' }],
    replacementOpenedBy: 'attacker',
  })])
  const result = run(next)
  assert.equal(result.ok, true)
  const saved = result.workspace.workspaceData.Placements[0]
  assert.equal(saved.replacementReportedAt, '2026-02-01')
  assert.equal(saved.replacementOpenedBy, actor.id)
  assert.notEqual(saved.replacementCaseId, undefined)
  assert.equal(saved.replacementCaseHistory.length, 1)
  assert.equal(saved.replacementCaseHistory[0].actorId, actor.id)
})

test('rejects a claim for a non-joined placement', () => {
  const next = workspace([placement({ status: 'Offer Accepted', replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })])
  assert.match(run(next).error, /Joined placement/)
})

test('rejects a claim outside the guarantee window', () => {
  const next = workspace([placement({ replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })])
  assert.match(run(next, workspace(), actor, { today: '2026-05-01' }).error, /not active/)
})

test('rejects claims without a reason or supported resolution', () => {
  const missingReason = placement({ replacementCaseStatus: 'Reported', requestedResolution: 'Other' })
  const missingResolution = placement({ replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.' })
  assert.match(run(workspace([missingReason])).error, /claim reason/)
  assert.match(run(workspace([missingResolution])).error, /requested replacement resolution/)
})

test('rejects invalid guarantee periods and joining dates', () => {
  assert.match(run(workspace([placement({ guaranteeDays: 1.5, replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })])).error, /whole number/)
  assert.match(run(workspace([placement({ joiningDate: '2026-02-30', replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })])).error, /valid joining date/)
})

test('requires unambiguous candidate and client links inside the workspace', () => {
  const badCandidate = placement({ candidateId: 'missing', replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })
  const badClient = placement({ clientId: 'missing', replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })
  assert.match(run(workspace([badCandidate])).error, /candidate/)
  assert.match(run(workspace([badClient])).error, /client/)
})

test('rejects a requirement linked to another client', () => {
  const next = workspace([placement({ replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })])
  next.requirements = [{ id: 'requirement-1', role: 'Sales Manager', clientId: 'another-client', client: 'Other' }]
  assert.match(run(next).error, /same client/)
})

test('allows Reported to Under review and appends actor-attributed history', () => {
  const previousPlacement = placement({ replacementCaseStatus: 'Reported', replacementCaseId: 'case-1', replacementReportedAt: '2026-01-15', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other', replacementCaseHistory: [] })
  const nextPlacement = { ...previousPlacement, replacementCaseStatus: 'Under review' }
  const result = run(workspace([nextPlacement]), workspace([previousPlacement]))
  assert.equal(result.ok, true)
  const saved = result.workspace.workspaceData.Placements[0]
  assert.equal(saved.replacementCaseHistory.length, 1)
  assert.equal(saved.replacementCaseHistory[0].fromStatus, 'Reported')
  assert.equal(saved.replacementCaseHistory[0].toStatus, 'Under review')
  assert.equal(saved.replacementUpdatedBy, actor.id)
})

test('rejects illegal transitions and terminal-case reopening', () => {
  const unreported = placement({ replacementCaseStatus: 'Resolved' })
  assert.match(run(workspace([unreported]), workspace()).error, /start in Reported/)
  const reported = placement({ replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })
  const directClose = { ...reported, replacementCaseStatus: 'Resolved', resolutionNotes: 'Reviewed and approved the agreed fee credit.' }
  assert.match(run(workspace([directClose]), workspace([reported])).error, /Invalid replacement case transition/)
  const closed = placement({ replacementCaseStatus: 'Resolved', replacementCaseId: 'case-closed', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other', resolutionNotes: 'Reviewed and approved the agreed fee credit.' })
  assert.match(run(workspace([{ ...closed, replacementCaseStatus: 'Under review' }]), workspace([closed])).error, /closed/)
})

test('only the owner can resolve or decline and closure needs resolution notes', () => {
  const previousPlacement = placement({ replacementCaseStatus: 'Under review', replacementCaseId: 'case-1', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Fee credit' })
  const nextPlacement = { ...previousPlacement, replacementCaseStatus: 'Resolved', resolutionNotes: 'Fee credit approved after client review.' }
  assert.equal(run(workspace([nextPlacement]), workspace([previousPlacement]), recruiter).status, 403)
  assert.match(run(workspace([{ ...nextPlacement, resolutionNotes: '' }]), workspace([previousPlacement])).error, /resolution notes/)
  const result = run(workspace([nextPlacement]), workspace([previousPlacement]))
  assert.equal(result.ok, true)
  assert.equal(result.workspace.workspaceData.Placements[0].replacementClosedBy, actor.id)
  assert.equal(result.workspace.workspaceData.Placements[0].replacementClosedAt, '2026-02-01')
})

test('locks claim reason, resolution and placement linkage after reporting', () => {
  const previousPlacement = placement({ replacementCaseStatus: 'Reported', replacementCaseId: 'case-1', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })
  assert.match(run(workspace([{ ...previousPlacement, replacementReason: 'Different reason after report' }]), workspace([previousPlacement])).error, /immutable/)
  assert.match(run(workspace([{ ...previousPlacement, clientId: 'client-2' }]), workspace([previousPlacement])).error, /locked/)
})

test('allows append-only notes while a case is active', () => {
  const previousPlacement = placement({ replacementCaseStatus: 'Under review', replacementCaseId: 'case-1', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other', replacementNotes: 'Initial contact logged.' })
  const nextPlacement = { ...previousPlacement, replacementNotes: 'Client requested another review call.' }
  const result = run(workspace([nextPlacement]), workspace([previousPlacement]))
  assert.equal(result.ok, true)
  assert.equal(result.workspace.workspaceData.Placements[0].replacementCaseHistory[0].action, 'note_added')
})

test('prevents deleting placements that have replacement history', () => {
  const previousPlacement = placement({ replacementCaseStatus: 'Resolved', replacementCaseHistory: [{ id: 'event-1' }] })
  assert.match(run(workspace([]), workspace([previousPlacement])).error, /cannot be deleted/)
})

test('rejects duplicate placement and case IDs', () => {
  const duplicatePlacements = workspace([placement(), placement({ id: 'placement-1' })])
  assert.match(run(duplicatePlacements, workspace([])).error, /Duplicate placement IDs/)
  const firstCase = placement({ replacementCaseStatus: 'Reported', replacementCaseId: 'case-1', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })
  const secondCase = placement({ id: 'placement-2', replacementCaseStatus: 'Reported', replacementCaseId: 'case-1', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })
  const duplicateCases = workspace([firstCase, secondCase])
  assert.match(run(duplicateCases, duplicateCases).error, /Duplicate replacement case IDs/)
})

test('migrates a legacy case ID on the next valid case update without losing history', () => {
  const previousPlacement = placement({ replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other', replacementReportedAt: '2026-01-15', replacementCaseHistory: [] })
  const result = run(workspace([{ ...previousPlacement, replacementCaseStatus: 'Under review' }]), workspace([previousPlacement]))
  assert.equal(result.ok, true)
  const saved = result.workspace.workspaceData.Placements[0]
  assert.ok(saved.replacementCaseId)
  assert.equal(saved.replacementReportedAt, '2026-01-15')
  assert.equal(saved.replacementCaseHistory.length, 1)
})

test('preserves server history and rejects client attempts to replace case audit data', () => {
  const previousPlacement = placement({ replacementCaseStatus: 'Under review', replacementCaseId: 'case-1', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other', replacementCaseHistory: [{ id: 'event-old', action: 'reported' }] })
  const nextPlacement = { ...previousPlacement, replacementCaseStatus: 'Replacement in progress', replacementCaseHistory: [{ id: 'forged', actorId: 'attacker' }], replacementUpdatedBy: 'attacker' }
  const result = run(workspace([nextPlacement]), workspace([previousPlacement]))
  assert.equal(result.ok, true)
  const saved = result.workspace.workspaceData.Placements[0]
  assert.equal(saved.replacementCaseHistory.length, 2)
  assert.equal(saved.replacementCaseHistory[0].id, 'event-old')
  assert.equal(saved.replacementCaseHistory[1].actorId, actor.id)
})

test('preserves server case audit fields when an unrelated placement field changes', () => {
  const previousPlacement = placement({
    replacementCaseStatus: 'Under review',
    replacementCaseId: 'case-1',
    replacementReason: 'Candidate resigned shortly after joining.',
    requestedResolution: 'Other',
    replacementReportedAt: '2026-01-15',
    replacementOpenedBy: actor.id,
    replacementCaseHistory: [{ id: 'event-old', action: 'reported' }],
  })
  const nextPlacement = {
    ...previousPlacement,
    fee: 25000,
    replacementCaseId: 'forged-case',
    replacementCaseHistory: [{ id: 'forged-event', actorId: 'attacker' }],
    replacementOpenedBy: 'attacker',
    replacementReportedAt: '1999-01-01',
  }
  const result = run(workspace([nextPlacement]), workspace([previousPlacement]))
  assert.equal(result.ok, true)
  const saved = result.workspace.workspaceData.Placements[0]
  assert.equal(saved.replacementCaseId, 'case-1')
  assert.equal(saved.replacementCaseHistory[0].id, 'event-old')
  assert.equal(saved.replacementOpenedBy, actor.id)
  assert.equal(saved.replacementReportedAt, '2026-01-15')
})

test('requires a secure ID generator and authenticated actor for case changes', () => {
  const next = workspace([placement({
    replacementCaseStatus: 'Reported',
    replacementReason: 'Candidate resigned shortly after joining.',
    requestedResolution: 'Other',
  })])
  const noGenerator = applyReplacementGuaranteeLifecycle(next, workspace(), actor, { today: '2026-02-01', at: '2026-02-01T10:00:00.000Z' })
  assert.match(noGenerator.error, /secure server ID generator/)
  const noActor = applyReplacementGuaranteeLifecycle(next, workspace(), null, { today: '2026-02-01', at: '2026-02-01T10:00:00.000Z', idFactory: () => 'event-1' })
  assert.equal(noActor.status, 403)
  assert.match(noActor.error, /authenticated workspace actor/)
})

test('rejects untrusted or invalid audit timestamps', () => {
  const next = workspace([placement({ replacementCaseStatus: 'Reported', replacementReason: 'Candidate resigned shortly after joining.', requestedResolution: 'Other' })])
  assert.match(run(next, workspace(), actor, { today: 'not-a-date' }).error, /audit time/)
})
