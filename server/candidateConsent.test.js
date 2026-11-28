import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCandidateConsentAction,
  enforceCandidateConsentBoundary,
  hasCurrentCandidateConsentEvidence,
  CONSENT_METHODS,
  CONSENT_PURPOSES,
} from '../src/candidateConsent.js';

const actor = { id: 'owner-1', name: 'Workspace Owner' };
const fixedNow = () => Date.parse('2026-11-26T12:00:00.000Z');
const baseCandidate = () => ({ id: 'candidate-1', name: 'Asha Rao', consentStatus: 'Not captured', consentDate: '' });
const workspace = (candidate = baseCandidate()) => ({ clients: [], requirements: [], candidates: [candidate], interviews: [], workspaceData: {} });
const capture = (overrides = {}) => ({
  action: 'capture',
  consentDate: '2026-11-25',
  method: CONSENT_METHODS[0],
  purposes: [CONSENT_PURPOSES[0], CONSENT_PURPOSES[1]],
  noticeVersion: 'privacy-notice-v1',
  evidenceReference: 'DOC-1001',
  ...overrides,
});

test('captures consent with server actor, timestamp and append-only evidence event', () => {
  const result = applyCandidateConsentAction(workspace(), 'candidate-1', capture(), actor, fixedNow);
  assert.equal(result.ok, true);
  assert.equal(result.candidate.consentStatus, 'Captured');
  assert.equal(result.candidate.consentDate, '2026-11-25');
  assert.equal(result.candidate.consentCapturedAt, '2026-11-26T12:00:00.000Z');
  assert.equal(result.candidate.consentCapturedBy, actor.id);
  assert.equal(result.candidate.consentHistory.length, 1);
  assert.equal(result.candidate.consentHistory[0].actorId, actor.id);
  assert.equal(result.candidate.consentHistory[0].noticeVersion, 'privacy-notice-v1');
  assert.equal(result.auditEvents[0].action, 'consent_captured');
  assert.ok(result.auditEvents[0].changedFields.includes('consentHistory'));
  assert.equal(JSON.stringify(result.auditEvents).includes('Asha Rao'), false);
});

test('rejects invalid, impossible and future consent dates', () => {
  for (const consentDate of ['2026-02-30', '2026-13-01', '2026-11-27', '26-11-2026']) {
    const result = applyCandidateConsentAction(workspace(), 'candidate-1', capture({ consentDate }), actor, fixedNow);
    assert.equal(result.ok, false, consentDate);
    assert.equal(result.status, 400);
  }
});

test('requires an allowed capture method, at least one unique purpose and a notice version', () => {
  const invalid = [
    capture({ method: 'Unverified Source' }),
    capture({ purposes: [] }),
    capture({ purposes: [CONSENT_PURPOSES[0], CONSENT_PURPOSES[0]] }),
    capture({ purposes: ['unapproved-purpose'] }),
    capture({ noticeVersion: ' ' }),
    capture({ noticeVersion: 'x'.repeat(81) }),
    capture({ evidenceReference: 'x'.repeat(121) }),
  ];
  for (const input of invalid) assert.equal(applyCandidateConsentAction(workspace(), 'candidate-1', input, actor, fixedNow).ok, false);
});

test('rejects a second capture while consent is already captured', () => {
  const current = { ...baseCandidate(), consentStatus: 'Captured', consentDate: '2026-11-25' };
  const result = applyCandidateConsentAction(workspace(current), 'candidate-1', capture(), actor, fixedNow);
  assert.equal(result.status, 409);
});

test('withdrawal requires currently captured consent and a meaningful reason', () => {
  assert.equal(applyCandidateConsentAction(workspace(), 'candidate-1', { action: 'withdraw', reason: 'Candidate requested withdrawal' }, actor, fixedNow).status, 409);
  const captured = { ...baseCandidate(), consentStatus: 'Captured', consentDate: '2026-11-25' };
  for (const reason of ['', 'No', 'x'.repeat(501)]) {
    const result = applyCandidateConsentAction(workspace(captured), 'candidate-1', { action: 'withdraw', reason }, actor, fixedNow);
    assert.equal(result.ok, false);
  }
});

test('withdrawal records server timestamp, actor and reason without replacing capture evidence', () => {
  const captured = { ...baseCandidate(), ...applyCandidateConsentAction(workspace(), 'candidate-1', capture(), actor, fixedNow).candidate };
  const withInterviews = {
    ...workspace(captured),
    interviews: [
      { id: 'interview-1', candidateId: 'candidate-1', status: 'Scheduled', outcome: 'Selected', followUpDate: '2026-11-28', history: [] },
      { id: 'interview-2', candidateId: 'candidate-1', status: 'Completed', outcome: 'Selected', history: [] },
    ],
  };
  const result = applyCandidateConsentAction(withInterviews, 'candidate-1', { action: 'withdraw', reason: 'Candidate requested withdrawal' }, actor, fixedNow);
  assert.equal(result.ok, true);
  assert.equal(result.candidate.consentStatus, 'Withdrawn');
  assert.equal(result.candidate.consentWithdrawnAt, '2026-11-26T12:00:00.000Z');
  assert.equal(result.candidate.consentWithdrawnBy, actor.id);
  assert.equal(result.candidate.consentHistory.length, 2);
  assert.equal(result.candidate.consentHistory[0].action, 'captured');
  assert.equal(result.candidate.consentHistory[1].action, 'withdrawn');
  assert.equal(result.candidate.consentHistory[1].reason, 'Candidate requested withdrawal');
  assert.equal(result.interviews[0].status, 'Cancelled');
  assert.equal(result.interviews[0].outcome, '');
  assert.equal(result.interviews[0].followUpDate, '');
  assert.equal(result.interviews[0].history.at(-1).action, 'cancelled_consent');
  assert.equal(result.interviews[1].status, 'Completed');
  assert.ok(result.auditEvents.some((event) => event.entityType === 'Interview' && event.action === 'cancelled_consent'));
});

test('allows re-capture after withdrawal while retaining the prior withdrawal event', () => {
  const captured = applyCandidateConsentAction(workspace(), 'candidate-1', capture(), actor, fixedNow).candidate;
  const withdrawn = applyCandidateConsentAction(workspace(captured), 'candidate-1', { action: 'withdraw', reason: 'Candidate requested withdrawal' }, actor, fixedNow).candidate;
  const recaptured = applyCandidateConsentAction(workspace(withdrawn), 'candidate-1', capture({ consentDate: '2026-11-26' }), actor, fixedNow);
  assert.equal(recaptured.ok, true);
  assert.equal(recaptured.candidate.consentStatus, 'Captured');
  assert.equal(recaptured.candidate.consentHistory.length, 3);
  assert.deepEqual(recaptured.candidate.consentHistory.map((event) => event.action), ['captured', 'withdrawn', 'captured']);
});

test('rejects missing and ambiguous candidate IDs', () => {
  assert.equal(applyCandidateConsentAction(workspace(), 'missing', capture(), actor, fixedNow).status, 404);
  const duplicate = workspace();
  duplicate.candidates.push({ ...baseCandidate(), name: 'Duplicate' });
  assert.equal(applyCandidateConsentAction(duplicate, 'candidate-1', capture(), actor, fixedNow).status, 409);
});

test('generic workspace writes preserve existing consent state and history', () => {
  const existing = {
    ...baseCandidate(),
    consentStatus: 'Captured',
    consentDate: '2026-11-25',
    consentMethod: 'Email',
    consentPurposes: [CONSENT_PURPOSES[0]],
    consentNoticeVersion: 'privacy-notice-v1',
    consentCapturedAt: '2026-11-25T09:00:00.000Z',
    consentCapturedBy: 'owner-1',
    consentHistory: [{ id: 'event-1', action: 'captured', actorId: 'owner-1' }],
  };
  const input = workspace({ ...existing, name: 'Asha Updated' });
  const result = enforceCandidateConsentBoundary(input, workspace(existing));
  assert.equal(result.error, undefined);
  assert.equal(result.workspace.candidates[0].name, 'Asha Updated');
  assert.equal(result.workspace.candidates[0].consentStatus, 'Captured');
  assert.deepEqual(result.workspace.candidates[0].consentHistory, existing.consentHistory);

  const forged = enforceCandidateConsentBoundary(
    workspace({ ...existing, consentStatus: 'Withdrawn', consentHistory: [] }),
    workspace(existing),
  );
  assert.match(forged.error, /dedicated consent workflow/);
});

test('rejects new candidates with client-forged consent evidence', () => {
  const input = workspace({ ...baseCandidate(), id: 'candidate-2', consentStatus: 'Captured', consentDate: '2026-11-25' });
  const result = enforceCandidateConsentBoundary(input, workspace());
  assert.match(result.error, /only be captured or withdrawn through the consent workflow/);
});

test('rejects duplicate candidate IDs before a consent boundary can be applied', () => {
  const input = workspace();
  input.candidates.push({ ...baseCandidate(), name: 'Second record' });
  const result = enforceCandidateConsentBoundary(input, null);
  assert.match(result.error, /Candidate IDs must be unique/);
});

test('rejects malformed consent history instead of silently replacing it', () => {
  const malformed = { ...baseCandidate(), consentHistory: 'not-an-array' };
  const result = applyCandidateConsentAction(workspace(malformed), 'candidate-1', capture(), actor, fixedNow);
  assert.equal(result.status, 409);
});

test('rejects invalid actor and unknown action', () => {
  assert.equal(applyCandidateConsentAction(workspace(), 'candidate-1', capture(), null, fixedNow).status, 401);
  assert.match(applyCandidateConsentAction(workspace(), 'candidate-1', { action: 'erase' }, actor, fixedNow).error, /capture or withdraw/);
});


test('prevents generic workspace updates from deleting a candidate with consent evidence', () => {
  const existing = {
    ...baseCandidate(),
    consentStatus: 'Withdrawn',
    consentDate: '2026-11-20',
    consentWithdrawnAt: '2026-11-25T10:00:00.000Z',
    consentHistory: [{ id: 'withdraw-1', action: 'withdrawn', actorId: actor.id }],
  };
  const result = enforceCandidateConsentBoundary({ ...workspace(), candidates: [] }, workspace(existing));
  assert.match(result.error, /cannot be deleted or re-keyed/);
});

test('rejects an invalid existing consent state instead of silently recapturing it', () => {
  const invalid = { ...baseCandidate(), consentStatus: 'Pending Review' };
  const result = applyCandidateConsentAction(workspace(invalid), 'candidate-1', capture(), actor, fixedNow);
  assert.equal(result.status, 409);
});


test('validates consent date against the agency calendar rather than UTC midnight', () => {
  const result = applyCandidateConsentAction(
    workspace(),
    'candidate-1',
    capture({ consentDate: '2026-11-27' }),
    actor,
    () => Date.parse('2026-11-26T20:00:00.000Z'),
    'Asia/Kolkata',
  );
  assert.equal(result.ok, true);
  assert.equal(result.candidate.consentDate, '2026-11-27');
});

test('requires a complete latest server-stamped evidence event for a current captured consent', () => {
  const captured = applyCandidateConsentAction(workspace(), 'candidate-1', capture(), actor, fixedNow);
  assert.equal(captured.ok, true);
  assert.equal(hasCurrentCandidateConsentEvidence(captured.candidate), true);
  const forged = { ...captured.candidate, consentCapturedBy: 'different-actor' };
  assert.equal(hasCurrentCandidateConsentEvidence(forged), false);
  const changedPurpose = { ...captured.candidate, consentPurposes: [] };
  assert.equal(hasCurrentCandidateConsentEvidence(changedPurpose), false);
  const legacySnapshot = { ...baseCandidate(), consentStatus: 'Captured', consentDate: '2026-11-25' };
  assert.equal(hasCurrentCandidateConsentEvidence(legacySnapshot), false);
});

test('allows an explicit re-verification capture for a legacy snapshot without evidence and clears prior withdrawal fields', () => {
  const legacy = {
    ...baseCandidate(),
    consentStatus: 'Captured',
    consentDate: '2026-11-20',
    consentWithdrawnAt: '2026-11-21T09:00:00.000Z',
    consentWithdrawalReason: 'Legacy withdrawal note',
    consentWithdrawnBy: 'owner-1',
  };
  const result = applyCandidateConsentAction(workspace(legacy), 'candidate-1', capture(), actor, fixedNow);
  assert.equal(result.ok, true);
  assert.equal(result.candidate.consentWithdrawnAt, '');
  assert.equal(result.candidate.consentWithdrawalReason, '');
  assert.equal(result.candidate.consentWithdrawnBy, '');
  assert.equal(hasCurrentCandidateConsentEvidence(result.candidate), true);
});

test('rejects client-supplied server identity, timestamp and unknown consent fields', () => {
  for (const extra of [{ actorId: 'forged' }, { at: '2026-11-20T00:00:00.000Z' }, { consentCapturedBy: 'forged' }, { tenantId: 'other' }]) {
    const result = applyCandidateConsentAction(workspace(), 'candidate-1', capture(extra), actor, fixedNow);
    assert.equal(result.ok, false);
    assert.match(result.error, /unsupported fields/i);
  }
});

test('withdrawal requires a current evidence event, not only a captured status snapshot', () => {
  const legacy = workspace({ ...baseCandidate(), consentStatus: 'Captured', consentDate: '2026-11-20' });
  const result = applyCandidateConsentAction(legacy, 'candidate-1', { action: 'withdraw', reason: 'Candidate requested withdrawal' }, actor, fixedNow);
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
});
