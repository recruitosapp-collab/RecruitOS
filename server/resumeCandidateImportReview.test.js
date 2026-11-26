import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareResumeCandidateImportReview } from './resumeCandidateImportReview.js'

function validInput(overrides = {}) {
  const sourceText = 'Rajesh Yadav is a Senior Recruiter. Email rajesh@example.com. Phone +91 98765 43210. Location Bareilly. 5 years of experience. Skills include sourcing and screening. Acme employed a Recruiter from 2021 to Present. MBA from ABC University in 2020. Notice period 30 days. Current CTC 8 LPA. Expected CTC 10 LPA.'
  const profile = {
    name: 'Rajesh Yadav',
    email: 'rajesh@example.com',
    phone: '+91 98765 43210',
    location: 'Bareilly',
    currentRole: 'Senior Recruiter',
    yearsExperience: 5,
    skills: ['sourcing', 'screening'],
    employment: [{ employer: 'Acme', title: 'Recruiter', start: '2021', end: 'Present', highlights: [] }],
    education: [{ institution: 'ABC University', qualification: 'MBA', year: '2020' }],
    noticePeriod: '30 days',
    currentCtc: '8 LPA',
    expectedCtc: '10 LPA',
  }
  const evidence = [
    ['name', 'Rajesh Yadav', 'Rajesh Yadav is a Senior Recruiter'],
    ['email', 'rajesh@example.com', 'Email rajesh@example.com'],
    ['phone', '+91 98765 43210', 'Phone +91 98765 43210'],
    ['location', 'Bareilly', 'Location Bareilly'],
    ['currentRole', 'Senior Recruiter', 'Senior Recruiter'],
    ['yearsExperience', 5, '5 years of experience'],
    ['skills.0', 'sourcing', 'Skills include sourcing'],
    ['skills.1', 'screening', 'and screening'],
    ['employment.0.employer', 'Acme', 'Acme employed'],
    ['employment.0.title', 'Recruiter', 'a Recruiter'],
    ['employment.0.start', '2021', 'from 2021'],
    ['employment.0.end', 'Present', 'to Present'],
    ['education.0.institution', 'ABC University', 'ABC University'],
    ['education.0.qualification', 'MBA', 'MBA'],
    ['education.0.year', '2020', 'in 2020'],
    ['noticePeriod', '30 days', 'Notice period 30 days'],
    ['currentCtc', '8 LPA', 'Current CTC 8 LPA'],
    ['expectedCtc', '10 LPA', 'Expected CTC 10 LPA'],
  ].map(([path, value, quote]) => ({ path, value, quote }))
  const content = JSON.stringify({ profile, evidence, uncertainties: [] })
  return { sourceText, content, existingCandidates: [], recruiters: [], ...overrides }
}

test('prepares a mapped candidate draft only after source-evidence validation', () => {
  const result = prepareResumeCandidateImportReview(validInput())
  assert.equal(result.ok, true)
  assert.equal(result.reviewStatus, 'ready_for_human_review')
  assert.equal(result.proposedCandidate.name, 'Rajesh Yadav')
  assert.equal(result.proposedCandidate.role, 'Senior Recruiter')
  assert.deepEqual(result.proposedCandidate.skills, ['sourcing', 'screening'])
  assert.deepEqual(result.proposedCandidate.workHistory, ['Acme · Recruiter · 2021 – Present'])
  assert.deepEqual(result.proposedCandidate.education, ['MBA · ABC University · 2020'])
})

test('normalizes exact email and phone matches without returning contact values', () => {
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates: [
    { id: 'c-1', recordCode: 'CND-001', name: 'Existing Candidate', email: 'RAJESH@example.com', phone: '1111111', recruiterId: 'r-1', recruiter: 'Recruiter One' },
    { id: 'c-2', recordCode: 'CND-002', name: 'Another Candidate', email: 'other@example.com', phone: '919876543210' },
  ], recruiters: [{ id: 'r-1', name: 'Recruiter One', status: 'Active' }] }))
  assert.equal(result.reviewStatus, 'blocked_duplicate_review')
  assert.equal(result.duplicateMatches.length, 2)
  assert.equal(result.duplicateMatchCount, 2)
  assert.deepEqual(result.duplicateMatches[0].matchedOn, ['email'])
  assert.deepEqual(result.duplicateMatches[1].matchedOn, ['phone'])
  const serialized = JSON.stringify(result.duplicateMatches)
  assert.equal(serialized.includes('rajesh@example.com'), false)
  assert.equal(serialized.includes('98765'), false)
})

test('blocks ambiguous email and phone matches pointing to different candidates', () => {
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates: [
    { id: 'email-match', email: 'rajesh@example.com', phone: '1111111' },
    { id: 'phone-match', email: 'other@example.com', phone: '919876543210' },
  ] }))
  assert.equal(result.reviewStatus, 'blocked_duplicate_review')
  assert.deepEqual(result.duplicateMatches.map((item) => item.candidateId).sort(), ['email-match', 'phone-match'])
})

test('classifies existing recruiter ownership and never changes it', () => {
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates: [
    { id: 'assigned', email: 'rajesh@example.com', recruiterId: 'r-1', recruiter: 'Recruiter One' },
    { id: 'unassigned', email: 'other@example.com', phone: '919876543210' },
  ], recruiters: [{ id: 'r-1', name: 'Recruiter One', status: 'Inactive' }] }))
  const assigned = result.duplicateMatches.find((item) => item.candidateId === 'assigned')
  const unassigned = result.duplicateMatches.find((item) => item.candidateId === 'unassigned')
  assert.equal(assigned.ownership.status, 'inactive')
  assert.equal(assigned.requiresOwnerReview, true)
  assert.equal(unassigned.ownership.status, 'unassigned')
  assert.equal(result.proposedCandidate.recruiterId, null)
  assert.equal(result.proposedCandidate.recruiter, '')
})

test('marks missing or ambiguous recruiter references unresolved', () => {
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates: [
    { id: 'stale', email: 'rajesh@example.com', recruiterId: 'missing' },
  ] }))
  assert.equal(result.duplicateMatches[0].ownership.status, 'unresolved')
  assert.equal(result.duplicateMatches[0].requiresOwnerReview, true)
})

test('preserves fields unsupported by the current candidate form instead of dropping them', () => {
  const result = prepareResumeCandidateImportReview(validInput())
  assert.deepEqual(result.unmappedFields, { noticePeriod: '30 days', currentCtc: '8 LPA', expectedCtc: '10 LPA' })
  assert.ok(result.warnings.some((item) => item.code === 'UNMAPPED_PROFILE_FIELDS'))
})

test('never infers consent, recruiter, vendor, candidate ID or record code', () => {
  const result = prepareResumeCandidateImportReview(validInput())
  const draft = result.proposedCandidate
  assert.equal(draft.consentStatus, 'Not captured')
  assert.equal(draft.consentDate, '')
  assert.equal(draft.retentionUntil, '')
  assert.equal(draft.recruiterId, null)
  assert.equal(draft.vendorId, '')
  assert.equal(Object.hasOwn(draft, 'id'), false)
  assert.equal(Object.hasOwn(draft, 'recordCode'), false)
  assert.equal(result.approvalRequired, true)
  assert.equal(result.canCreateCandidate, false)
  assert.equal(result.writePerformed, false)
})

test('surfaces same name and role only as a weak manual review signal', () => {
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates: [
    { id: 'weak', name: 'RAJESH-YADAV', role: 'senior recruiter', email: 'different@example.com', phone: '1111111' },
  ] }))
  assert.equal(result.reviewStatus, 'manual_identity_review')
  assert.equal(result.duplicateMatches.length, 0)
  assert.equal(result.weakReviewSignals.length, 1)
})

test('does not prepare an import plan when source evidence validation fails', () => {
  const input = validInput()
  const parsed = JSON.parse(input.content)
  parsed.evidence = []
  const result = prepareResumeCandidateImportReview({ ...input, content: JSON.stringify(parsed) })
  assert.equal(result.ok, false)
  assert.equal(result.reviewStatus, 'validation_failed')
  assert.equal(result.proposedCandidate, null)
  assert.equal(result.canCreateCandidate, false)
})

test('fails closed when candidate or recruiter snapshots exceed bounds', () => {
  assert.throws(() => prepareResumeCandidateImportReview(validInput({ existingCandidates: new Array(10_001).fill({}) })), /bounded/)
  assert.throws(() => prepareResumeCandidateImportReview(validInput({ recruiters: new Array(2_001).fill({}) })), /bounded/)
})

test('withholds malformed contact values and blocks identity-incomplete drafts', () => {
  const input = validInput()
  const parsed = JSON.parse(input.content)
  parsed.profile.email = 'not-an-email'
  parsed.profile.phone = '1234'
  parsed.evidence = parsed.evidence.filter((item) => !['email', 'phone'].includes(item.path))
  input.sourceText = input.sourceText.replace('Email rajesh@example.com', 'Email not-an-email')
  parsed.evidence.push({ path: 'email', value: 'not-an-email', quote: 'Email not-an-email' })
  input.sourceText = input.sourceText.replace('Phone +91 98765 43210', 'Phone 1234')
  parsed.evidence.push({ path: 'phone', value: '1234', quote: 'Phone 1234' })
  const result = prepareResumeCandidateImportReview({ ...input, content: JSON.stringify(parsed) })
  assert.equal(result.reviewStatus, 'blocked_incomplete_identity')
  assert.equal(result.proposedCandidate.email, '')
  assert.equal(result.proposedCandidate.phone, '')
  assert.equal(result.unmappedFields.email, 'not-an-email')
  assert.equal(result.unmappedFields.phone, '1234')
  assert.ok(result.warnings.some((item) => item.code === 'INVALID_CONTACT_FORMAT'))
})

test('classifies an unknown recruiter status as unresolved rather than assuming inactive', () => {
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates: [
    { id: 'unknown-status', email: 'rajesh@example.com', recruiterId: 'r-1' },
  ], recruiters: [{ id: 'r-1', name: 'Recruiter One' }] }))
  assert.equal(result.duplicateMatches[0].ownership.status, 'unresolved')
  assert.equal(result.duplicateMatches[0].requiresOwnerReview, true)
})

test('reports both exact identifiers when they point to the same existing candidate', () => {
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates: [
    { id: 'same-record', email: 'rajesh@example.com', phone: '919876543210' },
  ] }))
  assert.equal(result.duplicateMatches.length, 1)
  assert.equal(result.duplicateMatchCount, 1)
  assert.deepEqual(result.duplicateMatches[0].matchedOn, ['email', 'phone'])
})

test('caps returned match details while preserving total duplicate counts', () => {
  const existingCandidates = Array.from({ length: 125 }, (_, index) => ({ id: `dup-${index}`, email: 'rajesh@example.com' }))
  const result = prepareResumeCandidateImportReview(validInput({ existingCandidates }))
  assert.equal(result.reviewStatus, 'blocked_duplicate_review')
  assert.equal(result.duplicateMatchCount, 125)
  assert.equal(result.duplicateMatches.length, 100)
  assert.equal(result.duplicateMatchesTruncated, true)
})
