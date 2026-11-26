import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCandidateRegistryAudit, validateCandidateRegistryWorkspace } from './candidateRegistryValidation.js';

const actor = { id: 'user-1', name: 'Recruiter One' };
const fixed = { at: '2026-11-27T04:00:00.000Z', createId: () => '00000000-0000-4000-8000-000000000001' };
const candidate = (overrides = {}) => ({
  id: 'candidate-1', recordCode: 'CND-2026-0001', name: 'Asha Rao', role: 'Sales Manager',
  email: 'asha@example.com', phone: '+91 98765 43210', location: 'Delhi', experience: '5 years',
  skills: ['B2B Sales', 'CRM'], status: 'Sourced', source: 'Direct', recruiterId: null, recruiter: '',
  vendorId: null, vendorName: '', ownershipVendorId: null, ownershipVendorName: '',
  ownershipStatus: 'Not claimed', consentStatus: 'Not captured', consentDate: '', retentionUntil: '',
  workHistory: ['Acme · Sales Manager · 2022-2026'], education: ['MBA · Delhi University · 2021'],
  activities: [], submissions: [], ...overrides,
});
const workspace = (rows = [candidate()]) => ({
  candidates: rows,
  clients: [{ id: 'client-1', company: 'Acme India' }],
  requirements: [{ id: 'requirement-1', clientId: 'client-1', role: 'Sales Manager', status: 'Open' }],
  workspaceData: {
    Agreements: [],
    Recruiters: [{ id: 'recruiter-1', name: 'Recruiter One', status: 'Active' }],
    Vendors: [{ id: 'vendor-1', name: 'Vendor One', status: 'Active' }],
  },
});

test('server audit stamps new candidate identity and replaces browser-authored activity', () => {
  const input = workspace([candidate({ id: 'candidate-new', recordCode: '', activities: [{ id: 'fake', action: 'forged', at: '2000-01-01' }] })]);
  const result = applyCandidateRegistryAudit(input, null, actor, fixed);
  const saved = result.candidates[0];
  assert.equal(saved.recordCode, 'CND-candidate-new');
  assert.equal(saved.createdBy, actor.id);
  assert.equal(saved.updatedBy, actor.id);
  assert.equal(saved.createdAt, fixed.at);
  assert.equal(saved.updatedAt, fixed.at);
  assert.equal(saved.activities.length, 1);
  assert.equal(saved.activities[0].by, actor.name);
  assert.notEqual(saved.activities[0].id, 'fake');
  assert.equal(validateCandidateRegistryWorkspace(result, null), '');
});

test('rejects duplicate candidate IDs and case-insensitive candidate codes', () => {
  const duplicateId = workspace([candidate(), candidate({ recordCode: 'CND-2026-0002' })]);
  assert.match(validateCandidateRegistryWorkspace(duplicateId), /IDs.*unique/i);
  const duplicateCode = workspace([candidate(), candidate({ id: 'candidate-2', recordCode: 'cnd-2026-0001' })]);
  assert.match(validateCandidateRegistryWorkspace(duplicateCode), /record codes.*unique/i);
});

test('rejects missing names, invalid email and malformed phone', () => {
  assert.match(validateCandidateRegistryWorkspace(workspace([candidate({ name: ' ' })])), /name and target role/i);
  assert.match(validateCandidateRegistryWorkspace(workspace([candidate({ email: 'not-an-email' })])), /email/i);
  assert.match(validateCandidateRegistryWorkspace(workspace([candidate({ phone: '123' })])), /phone/i);
});

test('requires recruiter and vendor references to resolve within the workspace', () => {
  assert.match(validateCandidateRegistryWorkspace(workspace([candidate({ recruiterId: 'foreign-recruiter' })])), /recruiter.*workspace/i);
  assert.match(validateCandidateRegistryWorkspace(workspace([candidate({ vendorId: 'foreign-vendor' })])), /vendor.*workspace/i);
});

test('requires active ownership claims to have a valid vendor and chronological dates', () => {
  assert.match(validateCandidateRegistryWorkspace(workspace([candidate({
    ownershipStatus: 'Active', ownershipVendorId: 'vendor-1', ownershipStartDate: '2026-11-20', ownershipValidUntil: '2026-11-19',
  })])), /chronological/i);
  assert.equal(validateCandidateRegistryWorkspace(workspace([candidate({
    ownershipStatus: 'Active', ownershipVendorId: 'vendor-1', ownershipStartDate: '2026-11-20', ownershipValidUntil: '2026-12-20',
  })])), '');
});

test('preserves existing activity history and stamps only changed profile fields', () => {
  const previous = workspace([candidate({ activities: [{ id: 'ACT-old', action: 'Imported', at: '2026-01-01' }] })]);
  const next = structuredClone(previous);
  next.candidates[0].name = 'Asha Sharma';
  next.candidates[0].updatedAt = '2000-01-01T00:00:00.000Z';
  next.candidates[0].activities.unshift({ id: 'fake', action: 'Forged', at: '2000-01-01' });
  const result = applyCandidateRegistryAudit(next, previous, actor, fixed);
  assert.equal(result.candidates[0].updatedAt, fixed.at);
  assert.equal(result.candidates[0].updatedBy, actor.id);
  assert.deepEqual(result.candidates[0].activities.map((item) => item.id), [
    'ACT-00000000-0000-4000-8000-000000000001', 'ACT-old',
  ]);
});

test('candidate IDs, assigned record codes and retained profiles cannot be deleted or re-keyed', () => {
  const previous = workspace([candidate()]);
  const rekeyed = workspace([candidate({ id: 'candidate-2' })]);
  assert.match(validateCandidateRegistryWorkspace(rekeyed, previous), /record codes are immutable/i);
  assert.match(validateCandidateRegistryWorkspace(workspace([]), previous), /cannot be deleted/i);
});

test('unchanged legacy profile fields are not blocked by new-profile validation', () => {
  const legacy = candidate({ name: '', role: '', recordCode: 'CND-LEGACY-1' });
  assert.equal(validateCandidateRegistryWorkspace(workspace([legacy]), workspace([legacy])), '');
});

test('duplicate email profiles remain reviewable rather than silently merged', () => {
  const rows = workspace([candidate(), candidate({ id: 'candidate-2', recordCode: 'CND-2026-0002' })]);
  assert.equal(validateCandidateRegistryWorkspace(rows), '');
});

test('does not silently rewrite legacy candidate creation timestamps', () => {
  const previous = workspace([candidate({ createdAt: '2099-01-01T00:00:00.000Z', updatedAt: '2000-01-01T00:00:00.000Z' })]);
  const next = structuredClone(previous);
  const result = applyCandidateRegistryAudit(next, previous, actor, fixed);
  assert.equal(result.candidates[0].createdAt, '2099-01-01T00:00:00.000Z');
  assert.equal(result.candidates[0].updatedAt, fixed.at);
  assert.equal(result.candidates[0].createdBy, 'legacy-import');
  assert.equal(result.candidates[0].updatedBy, actor.id);
});

test('preserves trusted registry creator attribution and labels pre-registry profiles as legacy imports', () => {
  const trusted = workspace([candidate({ createdBy: 'original-actor', registryAttributionVersion: 1 })]);
  const trustedNext = structuredClone(trusted);
  trustedNext.candidates[0].name = 'Asha Sharma';
  const trustedResult = applyCandidateRegistryAudit(trustedNext, trusted, actor, fixed);
  assert.equal(trustedResult.candidates[0].createdBy, 'original-actor');
  assert.equal(trustedResult.candidates[0].updatedBy, actor.id);
  assert.equal(trustedResult.candidates[0].registryAttributionVersion, 1);

  const legacy = workspace([candidate({ createdBy: 'browser-supplied-actor' })]);
  const legacyNext = structuredClone(legacy);
  legacyNext.candidates[0].name = 'Asha Sharma';
  const legacyResult = applyCandidateRegistryAudit(legacyNext, legacy, actor, fixed);
  assert.equal(legacyResult.candidates[0].createdBy, 'legacy-import');
  assert.equal(legacyResult.candidates[0].updatedBy, actor.id);
});

test('ignores forged audit and registry metadata on unchanged candidate profiles', () => {
  const previous = workspace([candidate({
    createdAt: '2026-01-01T00:00:00.000Z', createdBy: 'trusted-actor',
    updatedAt: '2026-11-20T00:00:00.000Z', updatedBy: 'trusted-editor',
    registryAttributionVersion: 1,
  })]);
  const next = structuredClone(previous);
  Object.assign(next.candidates[0], {
    createdAt: '2000-01-01T00:00:00.000Z',
    createdBy: 'attacker',
    updatedAt: '2000-01-01T00:00:00.000Z',
    updatedBy: 'attacker',
    registryAttributionVersion: 0,
    activities: [{ id: 'forged', action: 'forged' }],
  });
  const result = applyCandidateRegistryAudit(next, previous, actor, fixed);
  assert.equal(result.candidates[0].createdAt, previous.candidates[0].createdAt);
  assert.equal(result.candidates[0].createdBy, 'trusted-actor');
  assert.equal(result.candidates[0].updatedAt, previous.candidates[0].updatedAt);
  assert.equal(result.candidates[0].updatedBy, 'trusted-editor');
  assert.equal(result.candidates[0].registryAttributionVersion, 1);
  assert.deepEqual(result.candidates[0].activities, previous.candidates[0].activities);
});

test('first candidate payload projection stamps legacy provenance for every candidate without fake activity', () => {
  const previous = workspace([candidate(), candidate({ id: 'candidate-2', recordCode: 'CND-2026-0002' })]);
  const next = structuredClone(previous);
  next.candidates[0].submissions = [{ id: 'submission-1', stage: 'Screening' }];
  const result = applyCandidateRegistryAudit(next, previous, actor, { ...fixed, forceProjection: true });
  assert.equal(result.candidates[0].registryAttributionVersion, 1);
  assert.equal(result.candidates[0].createdBy, 'legacy-import');
  assert.equal(result.candidates[0].updatedBy, 'legacy-import');
  assert.equal(result.candidates[1].registryAttributionVersion, 1);
  assert.equal(result.candidates[1].createdBy, 'legacy-import');
  assert.deepEqual(result.candidates[0].activities, previous.candidates[0].activities);
});
