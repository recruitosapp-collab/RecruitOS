import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCandidateRegistryLifecycle } from './candidateRegistryValidation.js';

const actor = { id: 'user-1', name: 'Recruiter One' };
const baseWorkspace = () => ({
  clients: [{ id: 'client-1', company: 'Acme India' }],
  requirements: [{ id: 'requirement-1', clientId: 'client-1', status: 'Open' }],
  candidates: [{
    id: 'candidate-1', recordCode: 'CND-00001', name: 'Asha Rao', role: 'Engineer',
    email: 'asha@example.com', phone: '+91 98765 43210', location: 'Delhi', experience: '5 years',
    skills: ['React', 'Node.js'], status: 'Sourced', source: 'Referral', consentStatus: 'Not captured',
    workHistory: ['Acme · Engineer · 2021–2024'], education: ['B.Tech · 2020'], activities: [], submissions: [],
  }],
  interviews: [],
  workspaceData: {
    Recruiters: [{ id: 'recruiter-1', name: 'Recruiter One', status: 'Active' }],
    Vendors: [{ id: 'vendor-1', name: 'Vendor One', status: 'Active' }],
    Placements: [],
  },
});
let sequence = 0;
const fixed = {
  at: '2026-11-27T00:00:00.000Z',
  idFactory: () => '00000000-0000-4000-8000-' + String(++sequence).padStart(12, '0'),
};

function addCandidate(workspace, overrides = {}) {
  workspace.candidates.push({
    id: 'candidate-2', name: 'Ravi Kumar', role: 'Backend Engineer', email: 'ravi@example.com',
    phone: '+91 91234 56789', location: 'Noida', experience: '4 years', skills: 'Node.js, PostgreSQL',
    status: 'Sourced', source: 'Referral', consentStatus: 'Not captured', workHistory: ['Beta · Developer'],
    education: ['BCA'], ...overrides,
  });
  return workspace;
}

test('creates candidate profile and normalized skills, employment, education and server audit', () => {
  const previous = baseWorkspace();
  const input = addCandidate(structuredClone(previous));
  const result = applyCandidateRegistryLifecycle(input, previous, actor, fixed);
  assert.equal(result.ok, true);
  const saved = result.workspace.candidates.find((row) => row.id === 'candidate-2');
  assert.equal(saved.recordCode, 'CND-00002');
  assert.equal(saved.createdBy, actor.id);
  assert.equal(saved.createdAt, fixed.at);
  assert.equal(saved.activities[0].actorId, actor.id);
  assert.equal(result.candidateRows.length, 2);
  assert.deepEqual(result.candidateSkills.filter((row) => row.candidateRecordId === 'candidate-2').map((row) => row.skillKey), ['node.js', 'postgresql']);
  assert.equal(result.candidateEmployments.find((row) => row.candidateRecordId === 'candidate-2').details, 'Beta · Developer');
  assert.equal(result.candidateEducation.find((row) => row.candidateRecordId === 'candidate-2').details, 'BCA');
  assert.equal(result.candidateEvents[0].action, 'created');
  assert.ok(result.candidateEvents[0].changedFields.includes('recordCode'));
});

test('updates a profile with server-owned activity and field-name-only event history', () => {
  const previous = baseWorkspace();
  const input = structuredClone(previous);
  input.candidates[0].location = 'Gurugram';
  input.candidates[0].activities = [{ id: 'forged', action: 'Forged activity', details: 'PII', at: '2000-01-01T00:00:00Z' }];
  input.candidates[0].updatedBy = 'attacker';
  const result = applyCandidateRegistryLifecycle(input, previous, actor, fixed);
  assert.equal(result.ok, true);
  assert.equal(result.workspace.candidates[0].updatedBy, actor.id);
  assert.equal(result.workspace.candidates[0].activities[0].action, 'Candidate profile updated');
  assert.equal(result.workspace.candidates[0].activities[0].details, 'location');
  assert.deepEqual(result.candidateEvents[0].changedFields, ['location']);
});

test('rejects immutable candidate identity and record-code changes', () => {
  const previous = baseWorkspace();
  const input = structuredClone(previous);
  input.candidates[0].id = 'candidate-2';
  assert.match(applyCandidateRegistryLifecycle(input, previous, actor, fixed).error, /delet|re-key/i);
  const codeChange = structuredClone(previous);
  codeChange.candidates[0].recordCode = 'CND-00999';
  assert.match(applyCandidateRegistryLifecycle(codeChange, previous, actor, fixed).error, /immutable/i);
});

test('rejects duplicate candidate IDs, record codes and normalized email addresses', () => {
  const previous = baseWorkspace();
  const duplicateId = addCandidate(structuredClone(previous), { id: 'candidate-1' });
  assert.match(applyCandidateRegistryLifecycle(duplicateId, previous, actor, fixed).error, /unique/i);
  const duplicateCode = addCandidate(structuredClone(previous), { recordCode: 'cnd-00001' });
  assert.match(applyCandidateRegistryLifecycle(duplicateCode, previous, actor, fixed).error, /record code/i);
  const duplicateEmail = addCandidate(structuredClone(previous), { email: ' ASHA@example.com ' });
  assert.match(applyCandidateRegistryLifecycle(duplicateEmail, previous, actor, fixed).error, /email/i);
});

test('rejects malformed contact details and invalid captured consent dates', () => {
  const previous = baseWorkspace();
  const badEmail = addCandidate(structuredClone(previous), { email: 'not-an-email' });
  assert.match(applyCandidateRegistryLifecycle(badEmail, previous, actor, fixed).error, /email/i);
  const badPhone = addCandidate(structuredClone(previous), { phone: '123' });
  assert.match(applyCandidateRegistryLifecycle(badPhone, previous, actor, fixed).error, /phone/i);
  const badConsent = addCandidate(structuredClone(previous), { consentStatus: 'Captured', consentDate: '2026-12-01' });
  assert.match(applyCandidateRegistryLifecycle(badConsent, previous, actor, fixed).error, /consent/i);
});

test('allows server-stamped one-way consent withdrawal but blocks consent capture or reactivation in the profile editor', () => {
  const previous = baseWorkspace();
  const existing = structuredClone(previous);
  existing.candidates[0].consentStatus = 'Captured';
  existing.candidates[0].consentDate = '2026-11-20';
  const update = structuredClone(existing);
  update.candidates[0].consentStatus = 'Withdrawn';
  update.candidates[0].consentWithdrawnAt = '2000-01-01T00:00:00.000Z';
  update.candidates[0].activities = [{ id: 'client-forged', action: 'Candidate withdrew consent', actorId: 'attacker', at: '2000-01-01T00:00:00.000Z' }];
  const withdrawn = applyCandidateRegistryLifecycle(update, existing, actor, fixed);
  assert.equal(withdrawn.ok, true);
  assert.equal(withdrawn.workspace.candidates[0].consentWithdrawnAt, fixed.at);
  assert.equal(withdrawn.workspace.candidates[0].activities[0].action, 'Candidate withdrew consent');
  assert.equal(withdrawn.workspace.candidates[0].activities[0].actorId, actor.id);
  assert.equal(withdrawn.workspace.candidates[0].activities[0].at, fixed.at);

  const reenable = structuredClone(withdrawn.workspace);
  reenable.candidates[0].consentStatus = 'Captured';
  assert.match(applyCandidateRegistryLifecycle(reenable, withdrawn.workspace, actor, fixed).error, /cannot be re-enabled/i);

  const changeEvidence = structuredClone(existing);
  changeEvidence.candidates[0].consentDate = '2026-11-21';
  assert.match(applyCandidateRegistryLifecycle(changeEvidence, existing, actor, fixed).error, /Captured consent evidence/i);

  const create = addCandidate(structuredClone(previous), { consentStatus: 'Captured', consentDate: '2026-11-20' });
  assert.match(applyCandidateRegistryLifecycle(create, previous, actor, fixed).error, /cannot self-assert captured consent/i);
});

test('assigns a missing legacy candidate code on the next authorized profile save and audits it', () => {
  const previous = baseWorkspace();
  delete previous.candidates[0].recordCode;
  const next = structuredClone(previous);
  const result = applyCandidateRegistryLifecycle(next, previous, actor, fixed);
  assert.equal(result.ok, true);
  assert.match(result.workspace.candidates[0].recordCode, /^CND-[0-9]{5}$/);
  assert.ok(result.candidateEvents[0].changedFields.includes('recordCode'));
});

test('validates recruiter/vendor attribution and vendor source linkage', () => {
  const previous = baseWorkspace();
  const badRecruiter = addCandidate(structuredClone(previous), { recruiterId: 'foreign-recruiter' });
  assert.match(applyCandidateRegistryLifecycle(badRecruiter, previous, actor, fixed).error, /recruiter/i);
  const badVendor = addCandidate(structuredClone(previous), { source: 'Vendor', vendorId: 'foreign-vendor' });
  assert.match(applyCandidateRegistryLifecycle(badVendor, previous, actor, fixed).error, /vendor/i);
  const missingVendor = addCandidate(structuredClone(previous), { source: 'Vendor' });
  assert.match(applyCandidateRegistryLifecycle(missingVendor, previous, actor, fixed).error, /linked to an active vendor/i);
});

test('freezes vendor/source attribution after a submission while preserving submission history', () => {
  const previous = baseWorkspace();
  previous.candidates[0].submissions = [{ id: 'SUB-1', requirementId: 'requirement-1', source: 'Referral' }];
  const input = structuredClone(previous);
  input.candidates[0].source = 'LinkedIn';
  assert.match(applyCandidateRegistryLifecycle(input, previous, actor, fixed).error, /attribution cannot change/i);
  const unchanged = applyCandidateRegistryLifecycle(structuredClone(previous), previous, actor, fixed);
  assert.equal(unchanged.ok, true);
});

test('preserves unchanged incomplete legacy candidates for review without inventing data', () => {
  const previous = { candidates: [{ id: 'legacy-1', name: '', email: 'bad-email', phone: 'x', submissions: [], activities: [] }], workspaceData: { Recruiters: [], Vendors: [] } };
  const result = applyCandidateRegistryLifecycle(structuredClone(previous), previous, actor, fixed);
  assert.equal(result.ok, true);
  assert.equal(result.candidateRows[0].needsReview, true);
  assert.equal(result.candidateRows[0].emailNormalized, null);
  assert.equal(result.workspace.candidates[0].name, '');
});

test('ignores forged activity and audit changes when the profile itself is unchanged', () => {
  const previous = baseWorkspace();
  const input = structuredClone(previous);
  input.candidates[0].activities = [{ id: 'fake', action: 'fake' }];
  input.candidates[0].createdBy = 'attacker';
  const result = applyCandidateRegistryLifecycle(input, previous, actor, fixed);
  assert.equal(result.ok, true);
  assert.deepEqual(result.candidateEvents, []);
  assert.deepEqual(result.workspace.candidates[0].activities, []);
  assert.equal(result.workspace.candidates[0].createdBy, undefined);
});
