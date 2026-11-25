import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyInterviewAudit, validateInterviewWorkspace } from './interviewValidation.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const candidate = (overrides = {}) => ({
  id: 'candidate-1',
  name: 'Asha Candidate',
  consentStatus: 'Captured',
  consentDate: '2026-11-20',
  submissions: [{ id: 'submission-1', requirementId: 'requirement-1', stage: 'Interview' }],
  ...overrides,
})
const requirement = (overrides = {}) => ({
  id: 'requirement-1',
  role: 'Account Executive',
  client: 'Northstar',
  status: 'Active',
  ...overrides,
})
const interview = (overrides = {}) => ({
  id: 'interview-1',
  recordCode: 'INT-2026-0001',
  candidate: 'Asha Candidate',
  candidateId: 'candidate-1',
  requirementId: 'requirement-1',
  role: 'Account Executive',
  client: 'Northstar',
  date: '2026-11-27',
  time: '10:30',
  type: 'Video',
  interviewer: 'Hiring Manager',
  status: 'Scheduled',
  outcome: '',
  followUpDate: '',
  meetingLink: 'https://meet.example.com/interview',
  feedback: '',
  history: [],
  ...overrides,
})
const workspace = (overrides = {}) => ({
  candidates: [candidate()],
  requirements: [requirement()],
  interviews: [interview()],
  ...overrides,
})

test('accepts a new interview linked to a consented candidate and an active requirement submission', () => {
  assert.equal(validateInterviewWorkspace(workspace()), '')
})

test('requires new interviews to reference a candidate by record ID', () => {
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ candidateId: '', id: 'interview-2', recordCode: 'INT-2026-0002' })] })), /candidate record ID/)
})

test('requires valid recorded candidate consent before scheduling', () => {
  assert.match(validateInterviewWorkspace(workspace({ candidates: [candidate({ consentStatus: 'Not captured', consentDate: '' })] })), /dated Captured candidate consent/)
  assert.match(validateInterviewWorkspace(workspace({ candidates: [candidate({ consentDate: '2026-02-30' })] })), /dated Captured candidate consent/)
})

test('validates interview calendar date, 24-hour time, type and meeting URL', () => {
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ date: '2026-02-30' })] })), /valid calendar date/)
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ time: '25:90' })] })), /24-hour HH:mm/)
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ type: 'Chat' })] })), /Interview type/)
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ meetingLink: 'javascript:alert(1)' })] })), /HTTP or HTTPS/)
})

test('validates optional follow-up dates and required position details', () => {
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ followUpDate: '2026-13-01' })] })), /follow-up date/)
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ role: ' ' })] })), /position is required/)
})

test('requires a linked requirement to exist and have an active candidate submission', () => {
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ requirementId: 'missing' })] })), /existing requirement/)
  assert.match(validateInterviewWorkspace(workspace({ candidates: [candidate({ submissions: [] })] })), /active submission/)
  assert.match(validateInterviewWorkspace(workspace({ requirements: [requirement({ status: 'Closed' })] })), /closed or inactive requirement/)
})

test('requires new interviews to start Scheduled and completed interviews to have a final outcome', () => {
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ status: 'Completed', outcome: 'Positive' })] })), /start in Scheduled/)
  const previous = workspace()
  const completedWithoutOutcome = workspace({ interviews: [interview({ status: 'Completed', outcome: '' })] })
  assert.match(validateInterviewWorkspace(completedWithoutOutcome, previous), /requires a Positive, Hold or Negative outcome/)
  const completed = workspace({ interviews: [interview({ status: 'Completed', outcome: 'Positive' })] })
  assert.equal(validateInterviewWorkspace(completed, previous), '')
})

test('allows an already scheduled interview to record its outcome after the requirement closes', () => {
  const previous = workspace()
  const next = workspace({
    requirements: [requirement({ status: 'Closed' })],
    interviews: [interview({ status: 'Completed', outcome: 'Positive' })],
  })
  assert.equal(validateInterviewWorkspace(next, previous), '')
})

test('does not permit a final outcome while an interview is still active', () => {
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ outcome: 'Positive' })] })), /only be recorded when the interview is Completed/)
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview({ status: 'Cancelled', outcome: 'Negative' })] })), /only be recorded when the interview is Completed/)
})

test('prevents reopening completed or cancelled interviews', () => {
  const previous = workspace({ interviews: [interview({ status: 'Completed', outcome: 'Positive' })] })
  const reopened = workspace({ interviews: [interview({ status: 'Scheduled', outcome: '', date: '2026-11-28' })] })
  assert.match(validateInterviewWorkspace(reopened, previous), /cannot be reopened/)
})

test('requires a date or time change when returning an Awaiting Feedback interview to Scheduled', () => {
  const previous = workspace({ interviews: [interview({ status: 'Awaiting Feedback' })] })
  const unchangedSlot = workspace({ interviews: [interview({ status: 'Scheduled' })] })
  assert.match(validateInterviewWorkspace(unchangedSlot, previous), /only when its date or time is changed/)
  const rescheduled = workspace({ interviews: [interview({ status: 'Scheduled', date: '2026-11-28' })] })
  assert.equal(validateInterviewWorkspace(rescheduled, previous), '')
})

test('prevents duplicate interview IDs, codes and active candidate time slots', () => {
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview(), interview({ id: 'interview-2', recordCode: 'INT-2026-0002' })] })), /same date and time/)
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview(), interview({ id: 'interview-2' })] })), /record IDs must be unique/)
  assert.match(validateInterviewWorkspace(workspace({ interviews: [interview(), interview({ id: 'interview-2', recordCode: 'INT-2026-0001', time: '11:00' })] })), /already in use/)
})

test('preserves interview history by preventing record deletion', () => {
  assert.match(validateInterviewWorkspace({ ...workspace(), interviews: [] }, workspace()), /cannot be deleted/)
})

test('allows a withdrawn candidate interview to be cancelled without an active submission', () => {
  const previous = workspace()
  const next = workspace({
    candidates: [candidate({ consentStatus: 'Withdrawn', consentWithdrawnAt: '2026-11-26T08:00:00.000Z', submissions: [{ id: 'submission-1', requirementId: 'requirement-1', stage: 'Withdrawn' }] })],
    interviews: [interview({ status: 'Cancelled' })],
  })
  assert.equal(validateInterviewWorkspace(next, previous), '')
})

test('server audit ignores client history and reminder metadata and attributes creation to the actor', () => {
  const forged = interview({
    createdAt: '1900-01-01T00:00:00.000Z',
    createdBy: 'attacker',
    reminderSentAt: '1900-01-01T00:00:00.000Z',
    reminderSentBy: 'attacker',
    history: [{ by: 'attacker', action: 'spoofed' }],
  })
  const audited = applyInterviewAudit(workspace({ interviews: [forged] }), null, { id: 'owner-1' }, '2026-11-26T10:00:00.000Z')
  const saved = audited.interviews[0]
  assert.equal(saved.createdAt, '2026-11-26T10:00:00.000Z')
  assert.equal(saved.createdBy, 'owner-1')
  assert.equal(saved.reminderSentAt, '')
  assert.equal(saved.reminderSentBy, '')
  assert.deepEqual(saved.history[0], {
    at: '2026-11-26T10:00:00.000Z',
    by: 'owner-1',
    action: 'created',
    changes: ['created'],
    to: { date: '2026-11-27', time: '10:30', status: 'Scheduled', outcome: '', followUpDate: '' },
  })
})

test('server audit preserves prior history and server-owned reminder metadata on update', () => {
  const previous = workspace({
    interviews: [interview({
      createdAt: '2026-11-20T10:00:00.000Z',
      createdBy: 'owner-1',
      reminderSentAt: '2026-11-25T09:00:00.000Z',
      reminderSentBy: 'owner-1',
      updatedAt: '2026-11-25T08:00:00.000Z',
      history: [{ at: '2026-11-20T10:00:00.000Z', by: 'owner-1', action: 'created' }],
    })],
  })
  const next = workspace({
    interviews: [interview({
      date: '2026-11-28',
      createdAt: '1900-01-01T00:00:00.000Z',
      createdBy: 'attacker',
      reminderSentAt: '',
      reminderSentBy: 'attacker',
      history: [{ by: 'attacker', action: 'spoofed' }],
    })],
  })
  const audited = applyInterviewAudit(next, previous, { id: 'recruiter-2' }, '2026-11-26T11:00:00.000Z')
  const saved = audited.interviews[0]
  assert.equal(saved.createdAt, '2026-11-20T10:00:00.000Z')
  assert.equal(saved.createdBy, 'owner-1')
  assert.equal(saved.reminderSentAt, '2026-11-25T09:00:00.000Z')
  assert.equal(saved.reminderSentBy, 'owner-1')
  assert.equal(saved.history.length, 2)
  assert.equal(saved.history[1].by, 'recruiter-2')
  assert.equal(saved.history[1].action, 'rescheduled')
  assert.equal(saved.history.some((entry) => entry.by === 'attacker'), false)
})

test('accepts stale client copies and preserves server-owned interview metadata', () => {
  const previous = workspace({
    interviews: [interview({
      createdAt: '2026-11-20T10:00:00.000Z',
      createdBy: 'owner-1',
      reminderSentAt: '2026-11-25T09:00:00.000Z',
      reminderSentBy: 'owner-1',
      history: [{ at: '2026-11-20T10:00:00.000Z', by: 'owner-1', action: 'created' }],
    })],
  })
  const staleClientCopy = workspace({ interviews: [interview({ updatedAt: '1900-01-01T00:00:00.000Z', history: [{ by: 'attacker' }] })] })
  assert.equal(validateInterviewWorkspace(staleClientCopy, previous), '')
  const audited = applyInterviewAudit(staleClientCopy, previous, { id: 'owner-1' }, '2026-11-26T11:30:00.000Z')
  const saved = audited.interviews[0]
  assert.equal(saved.createdAt, '2026-11-20T10:00:00.000Z')
  assert.equal(saved.createdBy, 'owner-1')
  assert.equal(saved.reminderSentAt, '2026-11-25T09:00:00.000Z')
  assert.equal(saved.reminderSentBy, 'owner-1')
  assert.equal(saved.updatedAt, '2026-11-25T08:00:00.000Z')
  assert.equal(saved.history[0].by, 'owner-1')
  assert.equal(saved.history.some((entry) => entry.by === 'attacker'), false)

  const legacyPrevious = workspace()
  const legacyNext = workspace({ interviews: [interview({ createdAt: '1900-01-01T00:00:00.000Z', createdBy: 'attacker' })] })
  const legacySaved = applyInterviewAudit(legacyNext, legacyPrevious, { id: 'owner-1' }, '2026-11-26T11:45:00.000Z').interviews[0]
  assert.equal(legacySaved.createdAt, '')
  assert.equal(legacySaved.createdBy, '')
})

test('candidate consent withdrawal automatically cancels active interviews with an attributed history event', () => {
  const previous = workspace()
  const next = workspace({ candidates: [candidate({ consentStatus: 'Withdrawn' })] })
  const audited = applyInterviewAudit(next, previous, { id: 'owner-1' }, '2026-11-26T12:00:00.000Z')
  const saved = audited.interviews[0]
  assert.equal(saved.status, 'Cancelled')
  assert.equal(saved.history.at(-1).action, 'cancelled_consent')
  assert.equal(saved.history.at(-1).reason, 'Candidate consent withdrawn')
  assert.equal(saved.history.at(-1).by, 'owner-1')
})

test('cancels active interviews when candidate consent is unavailable, not only when withdrawn', () => {
  const previous = workspace()
  const next = workspace({ candidates: [candidate({ consentStatus: 'Not captured', consentDate: '' })] })
  const audited = applyInterviewAudit(next, previous, { id: 'owner-1' }, '2026-11-26T12:30:00.000Z')
  const saved = audited.interviews[0]
  assert.equal(saved.status, 'Cancelled')
  assert.equal(saved.history.at(-1).action, 'cancelled_consent')
  assert.equal(saved.history.at(-1).reason, 'Candidate consent unavailable')
})

test('unchanged legacy interviews without candidate IDs or record codes remain readable', () => {
  const legacy = { id: 'legacy-1', candidate: 'Legacy Candidate', role: 'Recruiter', date: '2026-11-20', time: '09:00', type: 'Video', status: 'Scheduled' }
  const previous = workspace({ candidates: [], requirements: [], interviews: [legacy] })
  const next = workspace({ candidates: [], requirements: [], interviews: [{ ...legacy }] })
  assert.equal(validateInterviewWorkspace(next, previous), '')
})

test('workspace API validates interviews and applies server audit before persistence', async () => {
  const source = await readFile(join(root, 'server/index.js'), 'utf8')
  const start = source.indexOf("if (url.pathname === '/api/workspace' && request.method === 'PUT')")
  const end = source.indexOf("if (url.pathname === '/api/documents' && request.method === 'GET')", start)
  assert.ok(start >= 0 && end > start, 'workspace write route must exist')
  const route = source.slice(start, end)
  assert.match(source, /import \{ applyInterviewAudit, validateInterviewWorkspace \} from '\.\/interviewValidation\.js'/)
  assert.match(route, /validateInterviewWorkspace\(merged, current\)/)
  assert.match(route, /applyInterviewAudit\(consentAudited, current, actor\)/)
  assert.ok(route.indexOf('validateInterviewWorkspace') < route.indexOf('writeStore(workspaceFile'))
  assert.ok(route.indexOf('applyInterviewAudit') < route.indexOf('writeStore(workspaceFile'))
})

test('interview reminders require a linked candidate with valid captured consent', async () => {
  const source = await readFile(join(root, 'server/index.js'), 'utf8')
  const start = source.indexOf("if (request.method === 'POST' && url.pathname === '/api/interviews/reminder')")
  const end = source.indexOf("if (url.pathname === '/api/workspace' || url.pathname.startsWith('/api/documents'))", start)
  assert.ok(start >= 0 && end > start, 'interview reminder route must exist')
  const route = source.slice(start, end)
  assert.match(route, /find\(person => String\(person\.id\) === String\(interview\.candidateId\)\)/)
  assert.match(route, /candidate\?\.consentStatus !== 'Captured' \|\| !isValidConsentDate\(candidate\?\.consentDate\)/)
  assert.doesNotMatch(route, /find\(person => person\.name === interview\.candidate\)/)
})

test('positive interview feedback does not regress the candidate submission from Interview to Shortlisted', async () => {
  const source = await readFile(join(root, 'src/Interviews.jsx'), 'utf8')
  assert.match(source, /form\.status === 'Completed' && form\.outcome === 'Negative' \? 'Rejected'/)
  assert.doesNotMatch(source, /form\.status === 'Completed' && form\.outcome === 'Positive' \? 'Shortlisted'/)
})
