import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCandidateSubmissionLifecycle } from './candidateSubmissionLifecycle.js';

const actor = { id: 'user-1', name: 'Recruiter One' };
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
const baseWorkspace = () => ({
  clients: [{ id: 'client-1', company: 'Acme India' }],
  requirements: [{ id: 'requirement-1', recordCode: 'REQ-1', role: 'Software Engineer', clientId: 'client-1', client: 'Acme India', status: 'Active', openings: 1 }],
  candidates: [{ id: 'candidate-1', name: 'Asha Rao', ...capturedConsent(), source: 'Referral', submissions: [] }],
  interviews: [],
  workspaceData: { Recruiters: [{ id: 'recruiter-1', name: 'Recruiter One', status: 'Active' }], Vendors: [{ id: 'vendor-1', name: 'Vendor One', status: 'Active' }], Placements: [] },
});
let sequence = 0;
const fixed = {
  at: '2026-11-26T12:00:00.000Z',
  today: '2026-11-26',
  idFactory: () => '00000000-0000-4000-8000-' + String(++sequence).padStart(12, '0'),
};
const submission = (overrides = {}) => ({ id: 'SUB-1', requirementId: 'requirement-1', stage: 'Submitted', notes: 'Initial profile', ...overrides });

test('creates a tenant-local submission with server-owned audit history and normalized projection', () => {
  const input = baseWorkspace();
  input.candidates[0].submissions = [submission()];
  const result = applyCandidateSubmissionLifecycle(input, baseWorkspace(), actor, fixed);
  assert.equal(result.ok, true);
  const saved = result.workspace.candidates[0].submissions[0];
  assert.equal(saved.createdBy, actor.id);
  assert.equal(saved.createdAt, fixed.at);
  assert.equal(saved.serverCreated, true);
  assert.equal(saved.stageHistory[0].actorId, actor.id);
  assert.equal(saved.stageHistory[0].action, 'submitted');
  assert.equal(result.events.length, 1);
  assert.equal(result.changedSubmissions[0].candidateRecordId, 'candidate-1');
  assert.equal(result.workspace.requirements[0].status, 'Candidates Submitted');
});

test('rejects a legacy captured status/date snapshot without a current evidence event', () => {
  const input = baseWorkspace();
  delete input.candidates[0].consentHistory;
  input.candidates[0].consentMethod = '';
  input.candidates[0].consentCapturedAt = '';
  input.candidates[0].consentCapturedBy = '';
  input.candidates[0].submissions = [submission()];
  const result = applyCandidateSubmissionLifecycle(input, baseWorkspace(), actor, fixed);
  assert.equal(result.ok, false);
  assert.match(result.error, /consent/i);
});

test('rejects a submission without valid dated captured consent', () => {
  const input = baseWorkspace();
  input.candidates[0].consentStatus = 'Withdrawn';
  input.candidates[0].submissions = [submission()];
  const result = applyCandidateSubmissionLifecycle(input, baseWorkspace(), actor, fixed);
  assert.equal(result.ok, false);
  assert.match(result.error, /consent/i);
});

test('rejects a future consent date and a closed requirement', () => {
  const input = baseWorkspace();
  input.candidates[0].consentDate = '2026-12-01';
  input.candidates[0].submissions = [submission()];
  assert.equal(applyCandidateSubmissionLifecycle(input, baseWorkspace(), actor, fixed).ok, false);
  const closed = baseWorkspace();
  closed.requirements[0].status = 'Filled';
  closed.candidates[0].submissions = [submission()];
  assert.match(applyCandidateSubmissionLifecycle(closed, baseWorkspace(), actor, fixed).error, /open requirement/i);
});

test('rejects duplicate candidate-requirement submissions', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [submission()];
  const input = structuredClone(previous);
  input.candidates[0].submissions.push(submission({ id: 'SUB-2' }));
  assert.match(applyCandidateSubmissionLifecycle(input, previous, actor, fixed).error, /already has a submission/i);
});

test('generates unique submission IDs on the server instead of trusting browser IDs', () => {
  const input = baseWorkspace();
  input.candidates[0].submissions = [submission()];
  input.candidates.push({ id: 'candidate-2', ...capturedConsent('4a20d13b-1e3d-4d7f-9f9d-43b0c2a3b782'), submissions: [submission()] });
  const result = applyCandidateSubmissionLifecycle(input, baseWorkspace(), actor, fixed);
  assert.equal(result.ok, true);
  const ids = result.workspace.candidates.map((candidate) => candidate.submissions[0].id);
  assert.notEqual(ids[0], ids[1]);
  assert.match(ids[0], /^SUB-[0-9a-f-]{36}$/i);
});

test('rejects cross-workspace recruiter and vendor attribution', () => {
  const recruiter = baseWorkspace();
  recruiter.candidates[0].submissions = [submission({ recruiterId: 'foreign-recruiter' })];
  assert.match(applyCandidateSubmissionLifecycle(recruiter, baseWorkspace(), actor, fixed).error, /assigned recruiter/i);
  const vendor = baseWorkspace();
  vendor.candidates[0].source = 'Vendor';
  vendor.candidates[0].vendorId = 'foreign-vendor';
  vendor.candidates[0].submissions = [submission()];
  assert.match(applyCandidateSubmissionLifecycle(vendor, baseWorkspace(), actor, fixed).error, /source vendor/i);
});

test('stamps a valid stage transition and rejects client-forged history', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [submission()];
  const created = applyCandidateSubmissionLifecycle(previous, baseWorkspace(), actor, fixed);
  const input = structuredClone(created.workspace);
  input.candidates[0].submissions[0].stage = 'Screening';
  const updated = applyCandidateSubmissionLifecycle(input, created.workspace, actor, { ...fixed, at: '2026-11-26T12:05:00.000Z' });
  assert.equal(updated.ok, true);
  assert.equal(updated.workspace.candidates[0].submissions[0].stageHistory.at(-1).fromStage, 'Submitted');
  assert.equal(updated.workspace.candidates[0].submissions[0].stageHistory.at(-1).actorId, actor.id);
  const forged = structuredClone(input);
  forged.candidates[0].submissions[0].stageHistory[0].actorId = 'attacker';
  assert.match(applyCandidateSubmissionLifecycle(forged, created.workspace, actor, fixed).error, /append-only/i);
});

test('rejects invalid stage jumps and terminal stage edits', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [submission()];
  const created = applyCandidateSubmissionLifecycle(previous, baseWorkspace(), actor, fixed).workspace;
  const jump = structuredClone(created);
  jump.candidates[0].submissions[0].stage = 'Offer';
  assert.match(applyCandidateSubmissionLifecycle(jump, created, actor, fixed).error, /allowed recruitment pipeline/i);
  const rejected = structuredClone(created);
  rejected.candidates[0].submissions[0].stage = 'Rejected';
  const closed = applyCandidateSubmissionLifecycle(rejected, created, actor, fixed).workspace;
  const reopened = structuredClone(closed);
  reopened.candidates[0].submissions[0].stage = 'Screening';
  assert.match(applyCandidateSubmissionLifecycle(reopened, closed, actor, fixed).error, /immutable/i);
});

test('requires a joined placement before moving a submission to Placed', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [submission({ stage: 'Offer' })];
  const input = structuredClone(previous);
  input.candidates[0].submissions[0].stage = 'Placed';
  assert.match(applyCandidateSubmissionLifecycle(input, previous, actor, fixed).error, /placement is Joined/i);
  input.workspaceData.Placements.push({ id: 'placement-1', candidateId: 'candidate-1', requirementId: 'requirement-1', status: 'Joined' });
  const result = applyCandidateSubmissionLifecycle(input, previous, actor, fixed);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.requirements[0].status, 'Filled');
});

test('withdraws active submissions when candidate consent is withdrawn', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [submission()];
  const created = applyCandidateSubmissionLifecycle(previous, baseWorkspace(), actor, fixed);
  const input = structuredClone(created.workspace);
  input.candidates[0].consentStatus = 'Withdrawn';
  const result = applyCandidateSubmissionLifecycle(input, created.workspace, actor, fixed);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.candidates[0].submissions[0].stage, 'Withdrawn');
  assert.equal(result.events[0].action, 'consent_withdrawn');
});

test('preserves legacy submission history on unrelated candidate edits', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [{ ...submission(), createdAt: '2026-01-01T00:00:00.000Z', stageHistory: [{ stage: 'Submitted', at: '2026-01-01T00:00:00.000Z', by: 'Legacy user' }] }];
  const input = structuredClone(previous);
  input.candidates[0].name = 'Asha Updated';
  const result = applyCandidateSubmissionLifecycle(input, previous, actor, fixed);
  assert.equal(result.ok, true);
  assert.equal(result.events.length, 0);
  assert.deepEqual(result.workspace.candidates[0].submissions, previous.candidates[0].submissions);
});

test('prevents deletion or reassignment of records with submission history', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [submission()];
  const candidateDelete = structuredClone(previous);
  candidateDelete.candidates = [];
  assert.match(applyCandidateSubmissionLifecycle(candidateDelete, previous, actor, fixed).error, /cannot be deleted/i);
  const requirementDelete = structuredClone(previous);
  requirementDelete.requirements = [];
  assert.match(applyCandidateSubmissionLifecycle(requirementDelete, previous, actor, fixed).error, /requirement must resolve uniquely/i);
  const relink = structuredClone(previous);
  relink.clients.push({ id: 'client-2', company: 'Other Client' });
  relink.requirements[0].clientId = 'client-2';
  assert.match(applyCandidateSubmissionLifecycle(relink, previous, actor, fixed).error, /reassigned to another client/i);
});


test('supports the PRD candidate pipeline from submission through selection and offer', () => {
  let workspace = baseWorkspace();
  workspace.candidates[0].submissions = [submission()];
  let result = applyCandidateSubmissionLifecycle(workspace, baseWorkspace(), actor, fixed);
  assert.equal(result.ok, true);
  workspace = result.workspace;
  for (const stage of ['Screening', 'Shortlisted', 'Interview', 'Selected', 'Offered']) {
    const next = structuredClone(workspace);
    next.candidates[0].submissions[0].stage = stage;
    result = applyCandidateSubmissionLifecycle(next, workspace, actor, fixed);
    assert.equal(result.ok, true, result.error);
    workspace = result.workspace;
  }
  assert.equal(workspace.candidates[0].submissions[0].stage, 'Offered');
  assert.equal(workspace.requirements[0].status, 'Offer');
  assert.equal(workspace.candidates[0].submissions[0].stageHistory.length, 6);
});
