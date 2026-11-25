import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { applyPlacementChecklistAudit, validatePlacementWorkspace } from './placementValidation.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const base = () => ({
  clients: [{ id: 'client-1', company: 'Northstar' }],
  candidates: [{ id: 'candidate-1', name: 'Asha Candidate' }],
  requirements: [{ id: 'requirement-1', clientId: 'client-1', client: 'Northstar', role: 'Engineer' }],
  workspaceData: {
    Recruiters: [{ id: 'recruiter-1', name: 'Ravi Recruiter', status: 'Active' }],
    Vendors: [{ id: 'vendor-1', name: 'Partner One', status: 'Active' }],
    Placements: [],
  },
})
const checklist = () => [
  { id: 'doc-offer', label: 'Offer letter', required: true, done: false, completedAt: '', completedBy: '' },
  { id: 'doc-joining', label: 'Joining confirmation', required: true, done: false, completedAt: '', completedBy: '' },
]
const completedChecklist = () => checklist().map((item) => ({
  ...item,
  done: true,
  completedAt: '2026-11-26T08:00:00.000Z',
  completedBy: 'user-1',
}))
const placement = (overrides = {}) => ({
  id: 'placement-1',
  recordCode: 'PLC-0001',
  candidateId: 'candidate-1',
  candidate: 'Asha Candidate',
  clientId: 'client-1',
  client: 'Northstar',
  requirementId: 'requirement-1',
  role: 'Engineer',
  recruiterId: 'recruiter-1',
  recruiter: 'Ravi Recruiter',
  vendorId: 'vendor-1',
  vendor: 'Partner One',
  offerDate: '',
  joiningDate: '',
  offerAmount: 0,
  fee: 0,
  guaranteeDays: 0,
  guaranteeUntil: '',
  offerChecklist: checklist(),
  replacementCaseStatus: 'Not applicable',
  status: 'Offer Draft',
  ...overrides,
})
const withPlacement = (item, workspace = base()) => ({
  ...workspace,
  workspaceData: { ...workspace.workspaceData, Placements: [item] },
})
const joined = (overrides = {}) => placement({
  status: 'Joined',
  offerDate: '2026-11-01',
  joiningDate: '2026-11-26',
  offerAmount: 1200000,
  fee: 100000,
  guaranteeDays: 90,
  guaranteeUntil: '2027-02-24',
  offerChecklist: completedChecklist(),
  ...overrides,
})

test('accepts a new placement linked to an existing candidate, client, requirement, recruiter and vendor', () => {
  assert.equal(validatePlacementWorkspace(withPlacement(placement())), '')
})

test('rejects a new placement that skips the offer workflow', () => {
  assert.match(validatePlacementWorkspace(withPlacement(joined())), /must start at Offer Draft/)
})

test('rejects missing or mismatched candidate, client and requirement links', () => {
  assert.match(validatePlacementWorkspace(withPlacement(placement({ candidateId: 'missing' }))), /candidate/)
  assert.match(validatePlacementWorkspace(withPlacement(placement({ clientId: 'missing' }))), /client/)
  assert.match(validatePlacementWorkspace(withPlacement(placement({ requirementId: 'missing' }))), /requirement/)
  assert.match(validatePlacementWorkspace(withPlacement(placement({ requirementId: 'requirement-1', clientId: 'client-1' }), {
    ...base(),
    clients: [{ id: 'client-1', company: 'Northstar' }, { id: 'client-2', company: 'Other Client' }],
    requirements: [{ id: 'requirement-1', clientId: 'client-2', client: 'Other Client', role: 'Engineer' }],
  })), /must belong to the selected client/)
})

test('requires unique generated placement codes for new records', () => {
  assert.match(validatePlacementWorkspace(withPlacement(placement({ recordCode: '' }))), /generated placement record code/)
  const duplicateCodes = base()
  duplicateCodes.workspaceData.Placements = [placement(), placement({ id: 'placement-2' })]
  assert.match(validatePlacementWorkspace(duplicateCodes), /record codes must be unique/)
})

test('rejects invalid money, invalid calendar dates and fractional guarantee days', () => {
  assert.match(validatePlacementWorkspace(withPlacement(placement({ fee: -1 }))), /placement fee/)
  assert.match(validatePlacementWorkspace(withPlacement(placement({ offerAmount: 10.001 }))), /offered salary/)
  assert.match(validatePlacementWorkspace(withPlacement(placement({ offerDate: '2026-02-30' }))), /valid calendar date/)
  assert.match(validatePlacementWorkspace(withPlacement(placement({ guaranteeDays: 1.5 }))), /whole number/)
})

test('enforces the offer progression and required offer details before joining', () => {
  const draft = placement()
  const extended = placement({ offerDate: '2026-11-01', offerAmount: 1200000, status: 'Offer Extended' })
  assert.equal(validatePlacementWorkspace(withPlacement(extended), withPlacement(draft)), '')
  const accepted = placement({ offerDate: '2026-11-01', offerAmount: 1200000, status: 'Offer Accepted' })
  assert.equal(validatePlacementWorkspace(withPlacement(accepted), withPlacement(extended)), '')
  const skipped = joined()
  assert.match(validatePlacementWorkspace(withPlacement(skipped), withPlacement(draft)), /Offer Draft → Offer Extended/)
  const joinedPlacement = joined()
  assert.equal(validatePlacementWorkspace(withPlacement(joinedPlacement), withPlacement(accepted)), '')
})

test('requires joining date and matching guarantee end date when confirming a placement', () => {
  const accepted = placement({ offerDate: '2026-11-01', offerAmount: 1200000, status: 'Offer Accepted' })
  assert.match(validatePlacementWorkspace(withPlacement(placement({ ...accepted, status: 'Joined', offerChecklist: completedChecklist() })), withPlacement(accepted)), /joining date/)
  assert.match(validatePlacementWorkspace(withPlacement(joined({ guaranteeUntil: '2027-02-25' })), withPlacement(placement({ offerDate: '2026-11-01', offerAmount: 1200000, status: 'Offer Accepted' }))), /end date must match/)
})

test('protects joined placement identity and commercial terms from later edits', () => {
  const previous = withPlacement(joined())
  const next = withPlacement(joined({ fee: 125000 }))
  assert.match(validatePlacementWorkspace(next, previous), /fee cannot be changed/)
  assert.equal(validatePlacementWorkspace(withPlacement(joined({ replacementNotes: 'Client called about a claim.' })), previous), '')
})

test('locks joined placement role and placement code after confirmation', () => {
  const previous = withPlacement(joined())
  assert.match(validatePlacementWorkspace(withPlacement(joined({ role: 'Different role' })), previous), /role cannot be changed/)
  assert.match(validatePlacementWorkspace(withPlacement(joined({ recordCode: 'PLC-0099' })), previous), /recordCode cannot be changed/)
})

test('requires replacement claims to be reported within the guarantee window with a valid lifecycle', () => {
  const previous = withPlacement(joined())
  const lateClaim = joined({
    replacementCaseStatus: 'Reported',
    replacementReportedAt: '2027-03-01',
    replacementReason: 'Candidate resigned',
    requestedResolution: 'Replacement candidate',
  })
  assert.match(validatePlacementWorkspace(withPlacement(lateClaim), previous), /within the placement guarantee/)
  const reported = joined({
    replacementCaseStatus: 'Reported',
    replacementReportedAt: '2027-01-10',
    replacementReason: 'Candidate resigned',
    requestedResolution: 'Replacement candidate',
  })
  assert.equal(validatePlacementWorkspace(withPlacement(reported), previous), '')
  const skipped = joined({
    replacementCaseStatus: 'Replacement in progress',
    replacementReportedAt: '2027-01-10',
    replacementReason: 'Candidate resigned',
    requestedResolution: 'Replacement candidate',
  })
  assert.match(validatePlacementWorkspace(withPlacement(skipped), previous), /must move/)
})

test('requires closure metadata for resolved or declined replacement cases', () => {
  const previous = withPlacement(joined({
    replacementCaseStatus: 'Under review',
    replacementReportedAt: '2027-01-10',
    replacementReason: 'Candidate resigned',
    requestedResolution: 'Fee credit',
  }))
  const resolved = joined({
    replacementCaseStatus: 'Resolved',
    replacementReportedAt: '2027-01-10',
    replacementReason: 'Candidate resigned',
    requestedResolution: 'Fee credit',
    replacementClosedAt: '',
  })
  assert.match(validatePlacementWorkspace(withPlacement(resolved), previous), /closure date/)
})

test('allows the closure date only when a case is resolved or declined and then locks it', () => {
  const previous = withPlacement(joined({
    replacementCaseStatus: 'Under review',
    replacementReportedAt: '2027-01-10',
    replacementReason: 'Candidate resigned',
    requestedResolution: 'Fee credit',
  }))
  const closed = joined({
    replacementCaseStatus: 'Resolved',
    replacementReportedAt: '2027-01-10',
    replacementReason: 'Candidate resigned',
    requestedResolution: 'Fee credit',
    replacementClosedAt: '2027-01-15',
  })
  assert.equal(validatePlacementWorkspace(withPlacement(closed), previous), '')
  const rewritten = joined({ ...closed, replacementClosedAt: '2027-01-16' })
  assert.match(validatePlacementWorkspace(withPlacement(rewritten), withPlacement(closed)), /cannot be changed after it is recorded/)
})

test('rejects spoofed or inconsistent replacement status and duplicate placement IDs', () => {
  const previous = withPlacement(joined())
  const replacementWithoutCase = joined({ status: 'Replacement' })
  assert.match(validatePlacementWorkspace(withPlacement(replacementWithoutCase), previous), /without a recorded replacement case/)
  const duplicate = base()
  duplicate.workspaceData.Placements = [placement(), placement({ candidateId: 'candidate-1' })]
  assert.match(validatePlacementWorkspace(duplicate), /IDs must be unique/)
})

test('prevents deleting joined placements and their replacement history', () => {
  const previous = withPlacement(joined())
  assert.match(validatePlacementWorkspace(base(), previous), /cannot be deleted/)
})

test('allows owner bootstrap import of legacy joined placements without weakening new placement creation', () => {
  const imported = joined({ candidateId: undefined, clientId: undefined })
  assert.equal(validatePlacementWorkspace(withPlacement(imported), null, { isOwner: true }), '')
  assert.match(validatePlacementWorkspace(withPlacement(joined()), null, { isOwner: false }), /must start at Offer Draft/)
})

test('does not block unrelated workspace saves for unchanged legacy placement records', () => {
  const legacy = { id: 'legacy-1', candidate: 'Old Candidate', role: 'Old role', client: 'Old client', status: 'Legacy' }
  const previous = withPlacement(legacy)
  const next = withPlacement({ ...legacy })
  assert.equal(validatePlacementWorkspace(next, previous), '')
})


test('adds the default required document checklist to a new offer draft', () => {
  const at = '2026-11-26T08:30:00.000Z'
  const next = applyPlacementChecklistAudit(withPlacement(placement({ offerChecklist: [] })), null, { id: 'owner-1' }, at)
  const items = next.workspaceData.Placements[0].offerChecklist
  assert.equal(items.length, 7)
  assert.ok(items.every((item) => item.required === true && item.done === false))
  assert.ok(items.every((item) => item.id && item.completedAt === '' && item.completedBy === ''))
  assert.equal(validatePlacementWorkspace(next), '')
})

test('records checklist completion time and actor on the server, ignoring client-supplied metadata', () => {
  const previous = withPlacement(placement())
  const requested = placement({
    offerChecklist: checklist().map((item, index) => index === 0
      ? { ...item, done: true, completedAt: '2000-01-01T00:00:00.000Z', completedBy: 'attacker' }
      : item),
  })
  const next = applyPlacementChecklistAudit(withPlacement(requested), previous, { id: 'recruiter-7' }, '2026-11-26T09:00:00.000Z')
  const completed = next.workspaceData.Placements[0].offerChecklist[0]
  assert.equal(completed.completedAt, '2026-11-26T09:00:00.000Z')
  assert.equal(completed.completedBy, 'recruiter-7')
  assert.equal(validatePlacementWorkspace(next, previous), '')
})

test('does not allow new checklist items to be pre-completed at creation', () => {
  const requested = placement({ offerChecklist: checklist().map((item, index) => index === 0 ? { ...item, done: true } : item) })
  const next = applyPlacementChecklistAudit(withPlacement(requested), null, { id: 'owner-1' }, '2026-11-26T09:00:00.000Z')
  assert.match(validatePlacementWorkspace(next), /cannot be marked complete before they are saved/)
})

test('blocks joining until every required offer document is complete', () => {
  const accepted = placement({ offerDate: '2026-11-01', offerAmount: 1200000, status: 'Offer Accepted' })
  const incomplete = placement({ ...joined(), offerChecklist: checklist() })
  assert.match(validatePlacementWorkspace(withPlacement(incomplete), withPlacement(accepted)), /Complete every required offer document/)
  const complete = applyPlacementChecklistAudit(
    withPlacement(joined({ offerChecklist: checklist().map((item) => ({ ...item, done: true })) })),
    withPlacement(accepted),
    { id: 'owner-1' },
    '2026-11-26T09:00:00.000Z',
  )
  assert.equal(validatePlacementWorkspace(complete, withPlacement(accepted)), '')
})

test('locks checklist definitions after an offer is extended and preserves completed items', () => {
  const extended = placement({ offerDate: '2026-11-01', offerAmount: 1200000, status: 'Offer Extended' })
  const renamed = placement({
    ...extended,
    offerChecklist: checklist().map((item, index) => index === 0 ? { ...item, label: 'Replaced offer letter' } : item),
  })
  assert.match(validatePlacementWorkspace(withPlacement(renamed), withPlacement(extended)), /locked after an offer is extended/)
  const removed = placement({ ...extended, offerChecklist: [checklist()[1]] })
  assert.match(validatePlacementWorkspace(withPlacement(removed), withPlacement(extended)), /cannot be removed after an offer is extended/)
})

test('keeps optional documents from blocking joining but validates their completion metadata', () => {
  const optionalChecklist = [
    ...checklist(),
    { id: 'doc-optional', label: 'Optional reference letter', required: false, done: false, completedAt: '', completedBy: '' },
  ]
  const accepted = placement({ offerDate: '2026-11-01', offerAmount: 1200000, status: 'Offer Accepted', offerChecklist: optionalChecklist })
  const requested = joined({
    offerChecklist: optionalChecklist.map((item) => item.required ? { ...item, done: true } : item),
  })
  const audited = applyPlacementChecklistAudit(withPlacement(requested), withPlacement(accepted), { id: 'owner-1' }, '2026-11-26T09:00:00.000Z')
  assert.equal(validatePlacementWorkspace(audited, withPlacement(accepted)), '')
})


test('rejects duplicate checklist labels and malformed required/completion flags', () => {
  const duplicate = placement({ offerChecklist: [checklist()[0], { ...checklist()[1], label: 'Offer letter' }] })
  assert.match(validatePlacementWorkspace(withPlacement(duplicate)), /labels must be unique/)
  const malformed = placement({ offerChecklist: [{ ...checklist()[0], done: 'yes' }] })
  const audited = applyPlacementChecklistAudit(withPlacement(malformed), null, { id: 'owner-1' }, '2026-11-26T09:00:00.000Z')
  assert.match(validatePlacementWorkspace(audited), /flags must be boolean/)
})

test('does not rewrite an unchanged legacy string checklist during unrelated workspace edits', () => {
  const legacy = placement({ status: 'Offer Extended', offerChecklist: ['Offer letter', 'Joining confirmation'] })
  const previous = withPlacement(legacy)
  const requested = withPlacement({ ...legacy, replacementNotes: 'Client asked for a status update.' })
  const audited = applyPlacementChecklistAudit(requested, previous, { id: 'owner-1' }, '2026-11-26T09:00:00.000Z')
  assert.deepEqual(audited.workspaceData.Placements[0].offerChecklist, legacy.offerChecklist)
  assert.equal(audited.workspaceData.Placements[0].updatedBy, undefined)
  assert.equal(validatePlacementWorkspace(audited, previous), '')
})

test('does not permit changing a completed document label even while an offer is still a draft', () => {
  const previous = withPlacement(placement({
    offerChecklist: checklist().map((item, index) => index === 0
      ? { ...item, done: true, completedAt: '2026-11-26T08:00:00.000Z', completedBy: 'user-1' }
      : item),
  }))
  const next = withPlacement(placement({
    offerChecklist: [
      { ...previous.workspaceData.Placements[0].offerChecklist[0], label: 'Different document' },
      previous.workspaceData.Placements[0].offerChecklist[1],
    ],
  }))
  assert.match(validatePlacementWorkspace(next, previous), /Completed offer-document labels/)
})


test('requires legacy comma-separated offer documents to be completed before joining', () => {
  const accepted = placement({
    status: 'Offer Accepted',
    offerDate: '2026-11-01',
    offerAmount: 1200000,
    offerChecklist: 'Offer letter, Joining confirmation',
  })
  const requested = joined({ offerChecklist: 'Offer letter, Joining confirmation' })
  const audited = applyPlacementChecklistAudit(withPlacement(requested), withPlacement(accepted), { id: 'owner-1' }, '2026-11-26T09:00:00.000Z')
  assert.equal(audited.workspaceData.Placements[0].offerChecklist.length, 2)
  assert.match(validatePlacementWorkspace(audited, withPlacement(accepted)), /Complete every required offer document/)
})

test('workspace API invokes placement validation before persisting and returns a client error on invalid lifecycle data', async () => {
  const source = await readFile(join(root, 'server/index.js'), 'utf8')
  const start = source.indexOf("if (url.pathname === '/api/workspace' && request.method === 'PUT')")
  const end = source.indexOf("if (url.pathname === '/api/documents' && request.method === 'GET')", start)
  assert.ok(start >= 0 && end > start, 'workspace write route must exist')
  const route = source.slice(start, end)
  assert.match(source, /import \{ applyPlacementChecklistAudit, validatePlacementWorkspace \} from '\.\/placementValidation\.js'/)
  assert.match(route, /applyPlacementChecklistAudit\(roleMerged, current, actor\)/)
  assert.match(route, /validatePlacementWorkspace\(merged, current, actor\)/)
  assert.match(route, /if \(placementError\) return send\(response, 400/)
})
