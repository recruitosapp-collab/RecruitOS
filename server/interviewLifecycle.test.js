import assert from 'node:assert/strict';
import test from 'node:test';
import { applyInterviewLifecycle } from './interviewLifecycle.js';

const owner = { id: 'owner-1', name: 'Agency Owner', isOwner: true };
const actor = { id: 'interviewer-1', name: 'Interview Coordinator', isOwner: false };
const at = '2026-11-26T09:00:00.000Z';
const capturedConsent = (eventId = '4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b781') => ({
  consentStatus: 'Captured',
  consentDate: '2026-11-20',
  consentMethod: 'Email',
  consentPurposes: ['recruitment_and_job_matching'],
  consentNoticeVersion: 'privacy-notice-v1',
  consentEvidenceReference: '',
  consentCapturedAt: '2026-11-20T09:00:00.000Z',
  consentCapturedBy: 'owner-1',
  consentHistory: [{
    id: eventId, action: 'captured', at: '2026-11-20T09:00:00.000Z', actorId: 'owner-1',
    consentDate: '2026-11-20', method: 'Email',
    purposes: ['recruitment_and_job_matching'], noticeVersion: 'privacy-notice-v1',
  }],
});
let sequence = 0;
const workspace = () => ({
  clients: [{ id: 'client-1', company: 'Northstar' }, { id: 'client-2', company: 'Other Client' }],
  candidates: [{
    id: 'candidate-1',
    name: 'Asha Rao',
    recordCode: 'CAN-0001',
    ...capturedConsent(),
    submissions: [{ requirementId: 'requirement-1', stage: 'Interview' }],
  }],
  requirements: [{ id: 'requirement-1', clientId: 'client-1', client: 'Northstar', role: 'Engineer' }],
  interviews: [],
});
const interview = (overrides = {}) => ({
  id: 'interview-1',
  recordCode: 'INT-0001',
  candidateId: 'candidate-1',
  candidate: 'Asha Rao',
  requirementId: 'requirement-1',
  clientId: 'client-1',
  client: 'Northstar',
  role: 'Engineer',
  round: 'Round 1',
  date: '2026-11-27',
  time: '10:30',
  timeZone: 'Asia/Kolkata',
  durationMinutes: 60,
  type: 'Video',
  interviewer: 'Hiring Manager',
  meetingLink: 'https://meet.example.test/room/1',
  status: 'Scheduled',
  outcome: '',
  feedback: '',
  followUpDate: '',
  history: [],
  ...overrides,
});
function run(next, previous = null, user = actor, options = {}) {
  return applyInterviewLifecycle(next, previous, user, {
    at,
    today: '2026-11-26',
    timeZone: 'Asia/Kolkata',
    idFactory: () => 'event-' + (++sequence),
    ...options,
  });
}
const withInterview = (item, base = workspace()) => ({ ...base, interviews: [item] });
const advance = (result, status, overrides = {}) => {
  const next = structuredClone(result.workspace);
  next.interviews[0] = { ...next.interviews[0], ...overrides, status };
  return next;
};

test('creates a linked interview and stamps actor, time and append-only history on the server', () => {
  const result = run(withInterview(interview()));
  assert.equal(result.ok, true);
  const saved = result.workspace.interviews[0];
  assert.equal(saved.createdBy, actor.id);
  assert.equal(saved.updatedBy, actor.id);
  assert.equal(saved.createdAt, at);
  assert.equal(saved.history.length, 1);
  assert.equal(saved.history[0].actorId, actor.id);
  assert.equal(saved.history[0].at, at);
  assert.equal(saved.history[0].action, 'scheduled');
});

test('requires a candidate record ID for new interviews', () => {
  const item = interview({ candidateId: '' });
  assert.match(run(withInterview(item)).error, /candidate by record ID/);
});

test('rejects candidates outside the workspace and forged candidate names', () => {
  assert.match(run(withInterview(interview({ candidateId: 'other-tenant-candidate' }))).error, /candidate could not be found/);
  assert.match(run(withInterview(interview({ candidate: 'Different Person' }))).error, /does not match/);
});

test('requires a candidate submission before linking an interview to a requirement', () => {
  const base = workspace();
  base.candidates[0].submissions = [];
  assert.match(run(withInterview(interview(), base)).error, /exactly one submission/);
});

test('rejects a requirement linked to a different client', () => {
  const base = workspace();
  base.requirements[0].clientId = 'client-2';
  assert.match(run(withInterview(interview({ clientId: 'client-1' }), base)).error, /same workspace relationship/);
});

test('rejects unknown requirements and ambiguous candidate submissions', () => {
  assert.match(run(withInterview(interview({ requirementId: 'unknown' }))).error, /requirement could not be found/);
  const base = workspace();
  base.candidates[0].submissions.push({ requirementId: 'requirement-1' });
  assert.match(run(withInterview(interview(), base)).error, /duplicate submissions/);
});

test('validates real dates, 24-hour time and IANA time zones', () => {
  assert.match(run(withInterview(interview({ date: '2026-02-30' }))).error, /real calendar date/);
  assert.match(run(withInterview(interview({ time: '25:70' }))).error, /24-hour/);
  assert.match(run(withInterview(interview({ timeZone: 'Mars/Olympus' }))).error, /IANA time zone/);
});

test('validates interview type and HTTP meeting links', () => {
  assert.match(run(withInterview(interview({ type: 'Chat' }))).error, /Interview type/);
  assert.match(run(withInterview(interview({ meetingLink: 'javascript:alert(1)' }))).error, /HTTP or HTTPS/);
});

test('rejects past dates for new and rescheduled interviews', () => {
  assert.match(run(withInterview(interview({ date: '2026-11-25' }))).error, /cannot be scheduled in the past/);
  const previous = withInterview(interview());
  const next = withInterview(interview({ date: '2026-11-25' }));
  assert.match(run(next, previous).error, /rescheduled interview must be in the future/);
});

test('requires an actionable follow-up date while feedback is outstanding', () => {
  const created = run(withInterview(interview()));
  assert.equal(created.ok, true);
  assert.match(run(advance(created, 'Awaiting Feedback'), created.workspace).error, /follow-up date is required/);
  assert.match(run(advance(created, 'Awaiting Feedback', { followUpDate: '2026-11-26' }), created.workspace).error, /cannot be earlier/);
  const valid = run(advance(created, 'Awaiting Feedback', { followUpDate: '2026-11-28' }), created.workspace);
  assert.equal(valid.ok, true);
});

test('requires an explicit outcome before completing an interview', () => {
  const created = run(withInterview(interview({ date: '2026-11-26' })));
  assert.equal(created.ok, true);
  const incomplete = advance(created, 'Completed', { date: '2026-11-26' });
  assert.match(run(incomplete, created.workspace).error, /needs a Positive/);
  const completed = advance(created, 'Completed', { date: '2026-11-26', outcome: 'Positive' });
  const result = run(completed, created.workspace);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.interviews[0].history.at(-1).action, 'feedback_recorded');
  assert.match(run(withInterview(interview({ date: '2026-11-26', status: 'Completed', outcome: 'Positive' }))).error, /new interview must start in Scheduled/);
});

test('prevents skipped and unsupported status transitions', () => {
  const previous = withInterview(interview({ status: 'Awaiting Feedback', followUpDate: '2026-11-28' }));
  assert.match(run(withInterview(interview({ status: 'Cancelled' })), withInterview(interview({ status: 'Draft' }))).error, /allowed scheduling lifecycle/);
  const invalid = withInterview(interview({ status: 'Draft' }));
  assert.match(run(invalid, previous).error, /status is not supported/);
});

test('rescheduling an awaiting-feedback interview requires a new date and returns it to Scheduled', () => {
  const previousItem = interview({ status: 'Awaiting Feedback', followUpDate: '2026-11-28' });
  const previous = withInterview(previousItem);
  const next = withInterview(interview({ status: 'Scheduled', date: '2026-11-29', followUpDate: '', outcome: '' }));
  const result = run(next, previous);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.interviews[0].history.at(-1).action, 'rescheduled');
  assert.equal(result.workspace.interviews[0].history.at(-1).actorId, actor.id);
});

test('rejects a forged or truncated client activity history', () => {
  const previous = withInterview(interview());
  const next = withInterview(interview({ history: [{ id: 'fake', actorId: 'attacker' }] }));
  assert.match(run(next, previous).error, /history is server-managed/);
});

test('preserves legacy history when the browser omits it during an edit', () => {
  const legacy = [{ at: '2026-11-20T09:00:00.000Z', by: '', changes: ['created'] }];
  const previous = withInterview(interview({ history: legacy }));
  const next = withInterview(interview({ interviewer: 'New Hiring Manager', history: undefined }));
  delete next.interviews[0].history;
  const result = run(next, previous);
  assert.equal(result.ok, true);
  assert.deepEqual(result.workspace.interviews[0].history[0], legacy[0]);
  assert.equal(result.workspace.interviews[0].history.length, 2);
});

test('locks completed and cancelled interviews and prevents deletion', () => {
  const completed = withInterview(interview({ date: '2026-11-26', status: 'Completed', outcome: 'Positive' }));
  assert.match(run(withInterview(interview({ date: '2026-11-26', status: 'Completed', outcome: 'Positive', feedback: 'Changed' })), completed).error, /immutable/);
  const cancelled = withInterview(interview({ status: 'Cancelled' }));
  assert.match(run(withInterview(interview({ status: 'Scheduled' })), cancelled).error, /allowed scheduling lifecycle|immutable/);
  assert.match(run({ ...workspace(), interviews: [] }, withInterview(interview())).error, /cannot be deleted/);
});

test('rejects duplicate interview IDs and references', () => {
  const duplicateId = { ...workspace(), interviews: [interview(), interview({ recordCode: 'INT-0002' })] };
  assert.match(run(duplicateId).error, /IDs must be unique/);
  const duplicateCode = { ...workspace(), interviews: [interview(), interview({ id: 'interview-2' })] };
  assert.match(run(duplicateCode).error, /references must be unique/);
});

test('rejects forged timestamps and immutable record-code changes', () => {
  const previous = withInterview(interview());
  const next = withInterview(interview({ recordCode: 'INT-9999', updatedBy: 'attacker', updatedAt: '2000-01-01T00:00:00.000Z' }));
  assert.match(run(next, previous).error, /references cannot be changed/);
  const result = run(withInterview(interview({ interviewer: 'New Manager', updatedBy: 'attacker', updatedAt: '2000-01-01T00:00:00.000Z' })), previous);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.interviews[0].updatedBy, actor.id);
  assert.equal(result.workspace.interviews[0].updatedAt, at);
});

test('rejects an outcome of Reschedule without a new schedule', () => {
  assert.match(run(withInterview(interview({ outcome: 'Reschedule' })), withInterview(interview())).error, /new scheduled date or time/);
});

test('does not append history for a no-op update', () => {
  const previous = withInterview(interview());
  const created = run(previous);
  assert.equal(created.ok, true);
  const result = run(withInterview(created.workspace.interviews[0]), created.workspace);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.interviews[0].history.length, 1);
  assert.equal(result.workspace.interviews[0].updatedAt, created.workspace.interviews[0].updatedAt);
});

test('requires an authenticated actor and valid meeting metadata', () => {
  assert.equal(run(withInterview(interview()), null, {}).status, 403);
  assert.match(run(withInterview(interview({ feedback: 'x'.repeat(5001) }))).error, /5,000/);
  assert.match(run(withInterview(interview({ interviewer: 'x'.repeat(201) }))).error, /Interviewer name/);
});

test('preserves omitted legacy outcome, feedback and meeting fields during a no-op update', () => {
  const completed = interview({ date: '2026-11-26', status: 'Completed', outcome: 'Positive', feedback: 'Strong technical round', interviewer: 'Panel', meetingLink: 'https://meet.example.test/room/1' });
  const previous = withInterview(completed);
  const partial = withInterview({ id: completed.id, recordCode: completed.recordCode, candidateId: completed.candidateId, requirementId: completed.requirementId, date: completed.date, time: completed.time, status: completed.status });
  const result = run(partial, previous);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.interviews[0].outcome, 'Positive');
  assert.equal(result.workspace.interviews[0].feedback, 'Strong technical round');
  assert.equal(result.workspace.interviews[0].meetingLink, 'https://meet.example.test/room/1');
});

test('requires a position when an interview is not linked to a requirement', () => {
  assert.match(run(withInterview(interview({ requirementId: '', clientId: '', role: '' }))).error, /position is required/);
});

test('requires a named interview round and records round changes in the activity history', () => {
  assert.match(run(withInterview(interview({ round: '' }))).error, /round is required/);
  const created = run(withInterview(interview()));
  assert.equal(created.ok, true);
  const next = advance(created, 'Scheduled', { round: 'Technical Round' });
  const updated = run(next, created.workspace);
  assert.equal(updated.ok, true);
  assert.ok(updated.workspace.interviews[0].history.at(-1).changes.includes('round'));
  assert.equal(updated.workspace.interviews[0].round, 'Technical Round');
});


test('rejects a legacy captured status/date snapshot without a server-stamped evidence event', () => {
  const legacy = workspace();
  legacy.candidates[0].consentHistory = [];
  legacy.candidates[0].consentMethod = '';
  legacy.candidates[0].consentPurposes = [];
  legacy.candidates[0].consentNoticeVersion = '';
  legacy.candidates[0].consentCapturedAt = '';
  legacy.candidates[0].consentCapturedBy = '';
  assert.match(run(withInterview(interview(), legacy)).error, /valid, dated Captured candidate consent/);
});

test('requires dated Captured consent before creating or rescheduling an interview', () => {
  const base = workspace();
  base.candidates[0].consentStatus = 'Not captured';
  base.candidates[0].consentDate = '';
  assert.match(run(withInterview(interview(), base)).error, /valid, dated Captured candidate consent/);
  const invalidDate = workspace();
  invalidDate.candidates[0].consentDate = '2026-02-30';
  assert.match(run(withInterview(interview(), invalidDate)).error, /valid, dated Captured candidate consent/);
});

test('automatically cancels active interviews when candidate consent is withdrawn and audits the reason', () => {
  const previous = withInterview(interview());
  const next = structuredClone(previous);
  next.candidates[0].consentStatus = 'Withdrawn';
  const result = run(next, previous);
  assert.equal(result.ok, true);
  const saved = result.workspace.interviews[0];
  assert.equal(saved.status, 'Cancelled');
  assert.equal(saved.outcome, '');
  assert.equal(saved.followUpDate, '');
  assert.equal(saved.cancelReason, 'Candidate consent withdrawn');
  assert.equal(saved.history.at(-1).action, 'cancelled_consent');
  assert.equal(saved.history.at(-1).reason, 'Candidate consent withdrawn');
  assert.equal(saved.history.at(-1).actorId, actor.id);
});

test('requires one active submission and an open requirement before a new interview', () => {
  const rejected = workspace();
  rejected.candidates[0].submissions[0].stage = 'Rejected';
  assert.match(run(withInterview(interview(), rejected)).error, /exactly one active submission/);
  const closed = workspace();
  closed.requirements[0].status = 'Closed';
  assert.match(run(withInterview(interview(), closed)).error, /closed or inactive requirement/);
});

function secondCandidate(base) {
  base.candidates.push({ id: 'candidate-2', name: 'Ravi Shah', ...capturedConsent('4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b782'), submissions: [] });
  return base;
}
function secondInterview(overrides = {}) {
  return interview({
    id: 'interview-2',
    recordCode: 'INT-0002',
    candidateId: 'candidate-2',
    candidate: 'Ravi Shah',
    requirementId: '',
    clientId: '',
    client: '',
    role: 'Designer',
    time: '11:00',
    interviewer: 'Hiring Manager',
    history: [],
    ...overrides,
  });
}

test('rejects overlapping interviews for the same normalized interviewer across different candidates', () => {
  const base = secondCandidate(workspace());
  const result = run({ ...base, interviews: [interview(), secondInterview({ interviewer: ' hiring MANAGER ' })] });
  assert.equal(result.ok, false);
  assert.match(result.error, /Interviewer.*overlapping scheduled interview/);
});

test('rejects overlapping interviews for the same candidate even when the interviewer differs', () => {
  const second = secondInterview({
    candidateId: 'candidate-1',
    candidate: 'Asha Rao',
    interviewer: 'Different Panelist',
  });
  const result = run({ ...workspace(), interviews: [interview(), second] });
  assert.equal(result.ok, false);
  assert.match(result.error, /Candidate already has an overlapping scheduled interview/);
});

test('allows adjacent interviewer appointments because schedule intervals are half-open', () => {
  const base = secondCandidate(workspace());
  const result = run({ ...base, interviews: [interview(), secondInterview({ time: '11:30', durationMinutes: 30 })] });
  assert.equal(result.ok, true);
});

test('detects interviewer overlaps across different IANA time zones using UTC instants', () => {
  const base = secondCandidate(workspace());
  const result = run({ ...base, interviews: [interview(), secondInterview({ time: '05:15', timeZone: 'Europe/London' })] });
  assert.equal(result.ok, false);
  assert.match(result.error, /Interviewer.*overlapping scheduled interview/);
});

test('rejects nonexistent and ambiguous daylight-saving local times', () => {
  const spring = run(withInterview(interview({ date: '2026-03-08', time: '02:30', timeZone: 'America/New_York' })), null, actor, { today: '2026-03-01' });
  assert.match(spring.error, /ambiguous or does not exist/);
  const autumn = run(withInterview(interview({ date: '2026-11-01', time: '01:30', timeZone: 'America/New_York' })), null, actor, { today: '2026-10-01' });
  assert.match(autumn.error, /ambiguous or does not exist/);
});

test('validates interview duration and defaults legacy interviews to 60 minutes', () => {
  assert.match(run(withInterview(interview({ durationMinutes: 0 }))).error, /duration must be/);
  assert.match(run(withInterview(interview({ durationMinutes: 17 }))).error, /duration must be/);
  const legacy = interview();
  delete legacy.durationMinutes;
  const result = run(withInterview(legacy));
  assert.equal(result.ok, true);
  assert.equal(result.workspace.interviews[0].durationMinutes, 60);
});

test('does not block an unrelated workspace save for pre-existing unchanged overlapping legacy appointments', () => {
  const base = secondCandidate(workspace());
  const previous = { ...base, interviews: [interview(), secondInterview()] };
  const result = run(structuredClone(previous), previous);
  assert.equal(result.ok, true);
});


test('auto-cancels awaiting-feedback interviews when dated consent becomes unavailable, not only when explicitly withdrawn', () => {
  const previous = withInterview(interview({
    status: 'Awaiting Feedback',
    followUpDate: '2026-11-28',
    outcome: '',
  }));
  const next = structuredClone(previous);
  next.candidates[0].consentStatus = 'Not captured';
  next.candidates[0].consentDate = '';
  const result = run(next, previous);
  assert.equal(result.ok, true);
  const saved = result.workspace.interviews[0];
  assert.equal(saved.status, 'Cancelled');
  assert.equal(saved.cancelReason, 'Valid dated candidate consent is unavailable');
  assert.equal(saved.followUpDate, '');
  assert.equal(saved.history.at(-1).action, 'cancelled_consent');
  assert.equal(saved.history.at(-1).reason, 'Valid dated candidate consent is unavailable');
});


test('auto-cancels when consent is withdrawn during a duration change and rejects interviewer changes without an active submission', () => {
  const previous = withInterview(interview());
  const noConsent = structuredClone(previous);
  noConsent.candidates[0].consentStatus = 'Withdrawn';
  const durationChange = withInterview(interview({ durationMinutes: 90 }), noConsent);
  const cancelled = run(durationChange, previous);
  assert.equal(cancelled.ok, true);
  assert.equal(cancelled.workspace.interviews[0].status, 'Cancelled');
  assert.equal(cancelled.workspace.interviews[0].cancelReason, 'Candidate consent withdrawn');

  const noActiveSubmission = structuredClone(previous);
  noActiveSubmission.candidates[0].submissions[0].stage = 'Rejected';
  const interviewerChange = withInterview(interview({ interviewer: 'New Panelist' }), noActiveSubmission);
  assert.match(run(interviewerChange, previous).error, /exactly one active submission/);
});

test('allows feedback-only edits without re-requesting consent or revalidating a historical submission stage', () => {
  const previous = withInterview(interview());
  const next = structuredClone(previous);
  next.candidates[0].consentStatus = 'Withdrawn';
  next.candidates[0].submissions[0].stage = 'Rejected';
  next.interviews[0].feedback = 'Panel notes added';
  const result = run(next, previous);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.interviews[0].feedback, 'Panel notes added');
  assert.equal(result.workspace.interviews[0].status, 'Cancelled');
});
