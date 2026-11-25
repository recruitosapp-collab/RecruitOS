import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyCandidateConsentAudit, validateCandidateConsentWorkspace } from './candidateConsentValidation.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const candidate = (overrides = {}) => ({
  id: 'candidate-1',
  name: 'Asha Candidate',
  consentStatus: 'Captured',
  consentDate: '2026-11-20',
  consentWithdrawnAt: '',
  submissions: [],
  ...overrides,
})
const submission = (overrides = {}) => ({
  id: 'submission-1',
  requirementId: 'requirement-1',
  stage: 'Submitted',
  updatedAt: '2026-11-21T10:00:00.000Z',
  stageHistory: [{ stage: 'Submitted', at: '2026-11-20T10:00:00.000Z', by: 'Recruiter' }],
  ...overrides,
})
const workspace = (person) => ({ candidates: [person], requirements: [{ id: 'requirement-1', role: 'Engineer' }] })

test('allows a candidate profile to exist before consent is captured, but not a role submission', () => {
  assert.equal(validateCandidateConsentWorkspace(workspace(candidate({ consentStatus: 'Not captured', consentDate: '' }))), '')
  const next = workspace(candidate({ consentStatus: 'Not captured', consentDate: '', submissions: [submission()] }))
  assert.match(validateCandidateConsentWorkspace(next), /dated Captured consent is required/)
})

test('requires a valid calendar date when consent is first captured', () => {
  assert.match(validateCandidateConsentWorkspace(workspace(candidate({ consentDate: '' }))), /valid calendar consent date/)
  assert.match(validateCandidateConsentWorkspace(workspace(candidate({ consentDate: '2026-02-30' }))), /valid calendar consent date/)
  assert.equal(validateCandidateConsentWorkspace(workspace(candidate({ consentDate: '2026-11-20' }))), '')
})

test('allows a new requirement submission only with dated captured consent', () => {
  const previous = workspace(candidate({ submissions: [] }))
  const next = workspace(candidate({ submissions: [submission()] }))
  assert.equal(validateCandidateConsentWorkspace(next, previous), '')
  const noDate = workspace(candidate({ consentDate: '', submissions: [submission()] }))
  assert.match(validateCandidateConsentWorkspace(noDate, workspace(candidate({ consentDate: '' }))), /dated Captured consent is required/)
})

test('rejects duplicate requirement submissions and permits resubmission after withdrawal and fresh consent', () => {
  const before = workspace(candidate({ submissions: [submission({ stage: 'Submitted' })] }))
  const duplicate = workspace(candidate({ submissions: [submission({ stage: 'Submitted' }), submission({ id: 'submission-2', stage: 'Submitted' })] }))
  assert.match(validateCandidateConsentWorkspace(duplicate, before), /already has a submission/)
  const withdrawn = workspace(candidate({
    consentStatus: 'Withdrawn',
    consentDate: '2026-11-20',
    consentWithdrawnAt: '2026-11-22T10:00:00.000Z',
    submissions: [submission({ stage: 'Withdrawn' })],
  }))
  const resubmitted = workspace(candidate({
    consentStatus: 'Captured',
    consentDate: '2026-11-22',
    submissions: [submission({ stage: 'Withdrawn' }), submission({ id: 'submission-2', stage: 'Submitted' })],
  }))
  assert.equal(validateCandidateConsentWorkspace(resubmitted, withdrawn), '')
})

test('new submissions must start at Submitted and reference a requirement in the same workspace', () => {
  const invalidStage = workspace(candidate({ submissions: [submission({ stage: 'Interview' })] }))
  assert.match(validateCandidateConsentWorkspace(invalidStage), /must start at Submitted/)
  const invalidRequirement = workspace(candidate({ submissions: [submission({ requirementId: 'missing-requirement' })] }))
  assert.match(validateCandidateConsentWorkspace(invalidRequirement), /existing requirement in this workspace/)
})

test('prevents backward pipeline movement and edits to closed submissions', () => {
  const before = workspace(candidate({ submissions: [submission({ stage: 'Interview' })] }))
  const backwards = workspace(candidate({ submissions: [submission({ stage: 'Screening', updatedAt: '2026-11-22T10:00:00.000Z' })] }))
  assert.match(validateCandidateConsentWorkspace(backwards, before), /cannot move backwards/)
  const closed = workspace(candidate({ submissions: [submission({ stage: 'Withdrawn' })] }))
  const reopened = workspace(candidate({ submissions: [submission({ stage: 'Submitted', updatedAt: '2026-11-22T10:00:00.000Z' })] }))
  assert.match(validateCandidateConsentWorkspace(reopened, closed), /cannot be reopened/)
})

test('a withdrawn submission can only be closed without rewriting its other fields', () => {
  const before = workspace(candidate({ consentStatus: 'Withdrawn', submissions: [submission({ stage: 'Submitted' })] }))
  const notesChanged = workspace(candidate({ consentStatus: 'Withdrawn', submissions: [submission({ stage: 'Withdrawn', notes: 'changed' })] }))
  assert.match(validateCandidateConsentWorkspace(notesChanged, before), /Only an active submission may be moved to Withdrawn/)
})

test('blocks new submissions and pipeline progression after consent withdrawal', () => {
  const previous = workspace(candidate({ consentStatus: 'Withdrawn', consentWithdrawnAt: '2026-11-22T10:00:00.000Z', submissions: [submission({ stage: 'Withdrawn' })] }))
  const newSubmission = workspace(candidate({ consentStatus: 'Withdrawn', consentWithdrawnAt: '2026-11-22T10:00:00.000Z', submissions: [submission({ stage: 'Withdrawn' }), submission({ id: 'submission-2', stage: 'Submitted' })] }))
  assert.match(validateCandidateConsentWorkspace(newSubmission, previous), /dated Captured consent is required/)
  const progressed = workspace(candidate({ consentStatus: 'Withdrawn', consentWithdrawnAt: '2026-11-22T10:00:00.000Z', submissions: [submission({ stage: 'Interview', updatedAt: '2026-11-23T10:00:00.000Z' })] }))
  assert.match(validateCandidateConsentWorkspace(progressed, previous), /cannot progress or edit a submission/)
})

test('allows existing submissions to be explicitly withdrawn after consent is unavailable', () => {
  const before = workspace(candidate({ submissions: [submission()] }))
  const after = workspace(candidate({ consentStatus: 'Withdrawn', submissions: [submission({ stage: 'Withdrawn' })] }))
  assert.equal(validateCandidateConsentWorkspace(after, before), '')
})

test('prevents captured consent from being erased or its original date rewritten', () => {
  const before = workspace(candidate())
  assert.match(validateCandidateConsentWorkspace(workspace(candidate({ consentStatus: 'Not captured' })), before), /cannot be reset/)
  assert.match(validateCandidateConsentWorkspace(workspace(candidate({ consentDate: '2026-11-21' })), before), /cannot be rewritten/)
})

test('requires a new consent date after withdrawal before processing can resume', () => {
  const before = workspace(candidate({
    consentStatus: 'Withdrawn',
    consentDate: '2026-11-20',
    consentWithdrawnAt: '2026-11-22T10:00:00.000Z',
    submissions: [submission({ stage: 'Withdrawn' })],
  }))
  assert.match(validateCandidateConsentWorkspace(workspace(candidate({ consentStatus: 'Captured', consentDate: '2026-11-20', submissions: [submission({ stage: 'Withdrawn' })] })), before), /earlier than the recorded withdrawal/)
  assert.match(validateCandidateConsentWorkspace(workspace(candidate({ consentStatus: 'Captured', consentDate: '2026-11-21', submissions: [submission({ stage: 'Withdrawn' })] })), before), /earlier than the recorded withdrawal/)
  assert.equal(validateCandidateConsentWorkspace(workspace(candidate({ consentStatus: 'Captured', consentDate: '2026-11-22', submissions: [submission({ stage: 'Withdrawn' })] })), before), '')
  const withoutWithdrawalTimestamp = workspace(candidate({ consentStatus: 'Withdrawn', consentDate: '2026-11-20', consentWithdrawnAt: '', submissions: [submission({ stage: 'Withdrawn' })] }))
  assert.match(validateCandidateConsentWorkspace(workspace(candidate({ consentStatus: 'Captured', consentDate: '2026-11-20', submissions: [submission({ stage: 'Withdrawn' })] })), withoutWithdrawalTimestamp), /new consent date/)
})

test('withdrawal appends actor-attributed history and closes active submissions', () => {
  const before = workspace(candidate({ submissions: [submission()] }))
  const next = workspace(candidate({ consentStatus: 'Withdrawn', submissions: [submission()] }))
  const audited = applyCandidateConsentAudit(next, before, { id: 'owner-1', name: 'Workspace Owner' }, '2026-11-22T12:00:00.000Z')
  const saved = audited.candidates[0]
  assert.equal(saved.consentWithdrawnAt, '2026-11-22T12:00:00.000Z')
  assert.deepEqual(saved.consentHistory, [{ status: 'Withdrawn', recordedAt: '2026-11-22T12:00:00.000Z', recordedBy: 'owner-1' }])
  assert.equal(saved.submissions[0].stage, 'Withdrawn')
  assert.equal(saved.submissions[0].stageHistory.at(-1).by, 'Workspace Owner')
})

test('withdrawal stage history is rebuilt from server history rather than client-supplied entries', () => {
  const before = workspace(candidate({ submissions: [submission()] }))
  const next = workspace(candidate({
    consentStatus: 'Withdrawn',
    submissions: [submission({
      stage: 'Withdrawn',
      stageHistory: [{ stage: 'Withdrawn', at: 'spoofed', by: 'attacker', reason: 'Candidate consent withdrawn' }],
    })],
  }))
  const audited = applyCandidateConsentAudit(next, before, { id: 'owner-1', name: 'Workspace Owner' }, '2026-11-22T12:00:00.000Z')
  const history = audited.candidates[0].submissions[0].stageHistory
  assert.equal(history.length, 2)
  assert.equal(history[0].stage, 'Submitted')
  assert.equal(history[1].at, '2026-11-22T12:00:00.000Z')
  assert.equal(history[1].by, 'Workspace Owner')
  assert.equal(history.some((entry) => entry.by === 'attacker'), false)
})

test('automatically closes legacy active submissions when consent is already unavailable', () => {
  const before = workspace(candidate({ consentStatus: 'Not captured', consentDate: '', submissions: [submission()] }))
  const next = workspace(candidate({ consentStatus: 'Not captured', consentDate: '', submissions: [submission()] }))
  const audited = applyCandidateConsentAudit(next, before, { id: 'owner-1', name: 'Workspace Owner' }, '2026-11-22T12:00:00.000Z')
  assert.equal(audited.candidates[0].submissions[0].stage, 'Withdrawn')
  assert.equal(audited.candidates[0].submissions[0].stageHistory.at(-1).reason, 'Candidate consent unavailable')
})

test('re-consent appends a new immutable event and preserves the earlier withdrawal timestamp', () => {
  const before = workspace(candidate({
    consentStatus: 'Withdrawn',
    consentDate: '2026-11-20',
    consentWithdrawnAt: '2026-11-22T12:00:00.000Z',
    consentHistory: [{ status: 'Withdrawn', recordedAt: '2026-11-22T12:00:00.000Z', recordedBy: 'owner-1' }],
    submissions: [submission({ stage: 'Withdrawn' })],
  }))
  const next = workspace(candidate({ consentStatus: 'Captured', consentDate: '2026-11-23', submissions: [submission({ stage: 'Withdrawn' })] }))
  const audited = applyCandidateConsentAudit(next, before, { id: 'recruiter-2' }, '2026-11-23T09:00:00.000Z')
  const saved = audited.candidates[0]
  assert.equal(saved.consentWithdrawnAt, '2026-11-22T12:00:00.000Z')
  assert.equal(saved.consentReinstatedAt, '2026-11-23T09:00:00.000Z')
  assert.equal(saved.consentReinstatedBy, 'recruiter-2')
  assert.equal(saved.consentHistory.length, 2)
  assert.equal(saved.consentHistory[1].consentDate, '2026-11-23')
})

test('client-supplied consent history and audit timestamps cannot overwrite server history', () => {
  const before = workspace(candidate({
    consentStatus: 'Withdrawn',
    consentDate: '2026-11-20',
    consentWithdrawnAt: '2026-11-22T12:00:00.000Z',
    consentHistory: [{ status: 'Withdrawn', recordedAt: '2026-11-22T12:00:00.000Z', recordedBy: 'owner-1' }],
  }))
  const next = workspace(candidate({
    consentStatus: 'Withdrawn',
    consentDate: '2026-11-20',
    consentWithdrawnAt: '1900-01-01T00:00:00.000Z',
    consentHistory: [{ status: 'Captured', recordedAt: 'spoofed', recordedBy: 'attacker' }],
  }))
  const audited = applyCandidateConsentAudit(next, before, { id: 'owner-1' }, '2026-11-23T09:00:00.000Z')
  assert.deepEqual(audited.candidates[0].consentHistory, before.candidates[0].consentHistory)
  assert.equal(audited.candidates[0].consentWithdrawnAt, '2026-11-22T12:00:00.000Z')
})

test('preserves unchanged legacy captured candidates without a consent date', () => {
  const legacy = candidate({ consentDate: '' })
  assert.equal(validateCandidateConsentWorkspace(workspace({ ...legacy }), workspace({ ...legacy })), '')
})

test('workspace API validates consent before saving and records server-attributed history', async () => {
  const source = await readFile(join(root, 'server/index.js'), 'utf8')
  const start = source.indexOf("if (url.pathname === '/api/workspace' && request.method === 'PUT')")
  const end = source.indexOf("if (url.pathname === '/api/documents' && request.method === 'GET')", start)
  assert.ok(start >= 0 && end > start, 'workspace write route must exist')
  const route = source.slice(start, end)
  assert.match(source, /import \{ applyCandidateConsentAudit, isValidConsentDate, validateCandidateConsentWorkspace \} from '\.\/candidateConsentValidation\.js'/)
  assert.match(route, /validateCandidateConsentWorkspace\(merged, current\)/)
  assert.match(route, /applyCandidateConsentAudit\(merged, current, actor\)/)
  assert.match(route, /if \(candidateConsentError\) return send\(response, 400/)
  assert.ok(route.indexOf('validateCandidateConsentWorkspace') < route.indexOf('writeStore(workspaceFile'))
  assert.ok(route.indexOf('applyCandidateConsentAudit') < route.indexOf('writeStore(workspaceFile'))

  const vendorImportStart = source.indexOf("if (vendorSubmissionImportMatch && request.method === 'POST')")
  const vendorImportEnd = source.indexOf('if (vendorSubmissionMessagesMatch', vendorImportStart)
  assert.ok(vendorImportStart >= 0 && vendorImportEnd > vendorImportStart, 'vendor candidate import route must exist')
  const vendorImportRoute = source.slice(vendorImportStart, vendorImportEnd)
  assert.match(vendorImportRoute, /consent_confirmed !== true/)
  assert.match(vendorImportRoute, /validateCandidateConsentWorkspace\(nextWorkspace, current\)/)
  assert.match(vendorImportRoute, /applyCandidateConsentAudit\(nextWorkspace, current, actor\)/)
  assert.ok(vendorImportRoute.indexOf('validateCandidateConsentWorkspace') < vendorImportRoute.indexOf('writeStore(workspaceFile'))
})

test('candidate UI requires dated captured consent for single and bulk submissions', async () => {
  const source = await readFile(join(root, 'src/Candidates.jsx'), 'utf8')
  assert.match(source, /selected\?\.consentStatus === 'Captured'/)
  assert.match(source, /person\.consentStatus === 'Captured' && Boolean\(person\.consentDate\)/)
  assert.match(source, /consent not captured or dated/)
  assert.match(source, /consentHistory/)
  assert.match(source, /submission\.stage !== 'Withdrawn'/)
  assert.match(source, /submissionStages\.indexOf\(stage\) >= submissionStages\.indexOf\(submission\.stage\)/)
})
