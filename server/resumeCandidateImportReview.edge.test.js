import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareResumeCandidateImportReview } from './resumeCandidateImportReview.js'

function input(overrides = {}) {
  const sourceText = 'Rajesh Yadav is a Senior Recruiter. Email rajesh@example.com. Phone +91 98765 43210. Acme employed a Recruiter from 2021 to Present. Built sourcing pipeline. Reduced time to hire.'
  const profile = {
    name: 'Rajesh Yadav',
    email: 'rajesh@example.com',
    phone: '+91 98765 43210',
    currentRole: 'Senior Recruiter',
    skills: [],
    employment: [{
      employer: 'Acme',
      title: 'Recruiter',
      start: '2021',
      end: 'Present',
      highlights: ['Built sourcing pipeline', 'Reduced time to hire'],
    }],
    education: [],
  }
  const evidence = [
    ['name', 'Rajesh Yadav', 'Rajesh Yadav is a Senior Recruiter'],
    ['email', 'rajesh@example.com', 'Email rajesh@example.com'],
    ['phone', '+91 98765 43210', 'Phone +91 98765 43210'],
    ['currentRole', 'Senior Recruiter', 'Senior Recruiter'],
    ['employment.0.employer', 'Acme', 'Acme employed'],
    ['employment.0.title', 'Recruiter', 'a Recruiter'],
    ['employment.0.start', '2021', 'from 2021'],
    ['employment.0.end', 'Present', 'to Present'],
    ['employment.0.highlights.0', 'Built sourcing pipeline', 'Built sourcing pipeline'],
    ['employment.0.highlights.1', 'Reduced time to hire', 'Reduced time to hire'],
  ].map(([path, value, quote]) => ({ path, value, quote }))
  return {
    sourceText,
    content: JSON.stringify({ profile, evidence, uncertainties: [] }),
    existingCandidates: [],
    recruiters: [],
    ...overrides,
  }
}

test('preserves extracted employment highlights and original contact formatting', () => {
  const result = prepareResumeCandidateImportReview(input())
  assert.equal(result.ok, true)
  assert.match(result.proposedCandidate.workHistory[0], /Built sourcing pipeline; Reduced time to hire/)
  assert.equal(result.proposedCandidate.email, 'rajesh@example.com')
  assert.equal(result.proposedCandidate.phone, '+91 98765 43210')
})

test('flags recruiter ID and recruiter name disagreement as unresolved ownership', () => {
  const result = prepareResumeCandidateImportReview(input({
    existingCandidates: [{
      id: 'conflict',
      email: 'rajesh@example.com',
      recruiterId: 'r-1',
      recruiter: 'Different Recruiter',
    }],
    recruiters: [{ id: 'r-1', name: 'Recruiter One', status: 'Active' }],
  }))
  assert.equal(result.duplicateMatches[0].ownership.status, 'unresolved')
  assert.equal(result.duplicateMatches[0].requiresOwnerReview, true)
})

test('requires manual review when one contact value is malformed even if the other is usable', () => {
  const draft = input()
  const parsed = JSON.parse(draft.content)
  parsed.profile.email = 'not-an-email'
  draft.sourceText = draft.sourceText.replace('Email rajesh@example.com', 'Email not-an-email')
  parsed.evidence = parsed.evidence.filter((item) => item.path !== 'email')
  parsed.evidence.push({ path: 'email', value: 'not-an-email', quote: 'Email not-an-email' })
  const result = prepareResumeCandidateImportReview({ ...draft, content: JSON.stringify(parsed) })
  assert.equal(result.reviewStatus, 'manual_identity_review')
  assert.equal(result.proposedCandidate.email, '')
  assert.equal(result.proposedCandidate.phone, '+91 98765 43210')
})
