import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceCandidateSubmissionsForPlacement, nextRequirementStatusAfterPlacement } from '../src/placementRequirementStatus.js'

test('an extended or accepted offer advances an open requirement to Offer', () => {
  for (const placementStatus of ['Offer Extended', 'Offer Accepted']) {
    assert.equal(nextRequirementStatusAfterPlacement(
      { id: 'REQ-1', status: 'Interview', openings: 2 },
      [{ requirementId: 'REQ-1', status: placementStatus }],
    ), 'Offer')
  }
})

test('a joined placement fills a single-opening requirement', () => {
  assert.equal(nextRequirementStatusAfterPlacement(
    { id: 'REQ-1', status: 'Offer', openings: 1 },
    [{ requirementId: 'REQ-1', status: 'Joined' }],
  ), 'Filled')
})

test('a multi-opening requirement stays open until every opening has a joined placement', () => {
  const requirement = { id: 'REQ-1', status: 'Offer', openings: 2 }
  assert.equal(nextRequirementStatusAfterPlacement(requirement, [
    { requirementId: 'REQ-1', status: 'Joined' },
  ]), null)
  assert.equal(nextRequirementStatusAfterPlacement(requirement, [
    { requirementId: 'REQ-1', status: 'Joined' },
    { requirementId: 'REQ-1', status: 'Joined' },
  ]), 'Filled')
})

test('placements for another requirement do not affect the requirement', () => {
  assert.equal(nextRequirementStatusAfterPlacement(
    { id: 'REQ-1', status: 'Interview', openings: 1 },
    [{ requirementId: 'REQ-2', status: 'Joined' }],
  ), null)
})

test('non-offer and non-joined placement states do not advance a requirement', () => {
  for (const status of ['Offer Draft', 'Replacement', 'Cancelled']) {
    assert.equal(nextRequirementStatusAfterPlacement(
      { id: 'REQ-1', status: 'Interview', openings: 1 },
      [{ requirementId: 'REQ-1', status }],
    ), null)
  }
})

test('terminal and paused requirements are never reopened or regressed', () => {
  for (const status of ['Filled', 'Closed', 'Cancelled', 'On Hold']) {
    assert.equal(nextRequirementStatusAfterPlacement(
      { id: 'REQ-1', status, openings: 1 },
      [{ requirementId: 'REQ-1', status: 'Offer Accepted' }],
    ), null)
  }
})

test('missing requirement identifiers and records are no-ops', () => {
  assert.equal(nextRequirementStatusAfterPlacement(null, []), null)
  assert.equal(nextRequirementStatusAfterPlacement({ status: 'Interview' }, [{ status: 'Joined' }]), null)
})

test('duplicate joined placement rows for one candidate count as one filled opening', () => {
  assert.equal(nextRequirementStatusAfterPlacement(
    { id: 'REQ-1', status: 'Offer', openings: 2 },
    [
      { id: 'PLC-1', requirementId: 'REQ-1', candidateId: 'CAN-1', status: 'Joined' },
      { id: 'PLC-2', requirementId: 'REQ-1', candidateId: 'CAN-1', status: 'Joined' },
    ],
  ), null)
})

test('distinct joined candidates fill distinct openings', () => {
  assert.equal(nextRequirementStatusAfterPlacement(
    { id: 'REQ-1', status: 'Offer', openings: 2 },
    [
      { id: 'PLC-1', requirementId: 'REQ-1', candidateId: 'CAN-1', status: 'Joined' },
      { id: 'PLC-2', requirementId: 'REQ-1', candidateId: 'CAN-2', status: 'Joined' },
    ],
  ), 'Filled')
})

test('placement updates only submissions linked to its explicit requirement', () => {
  const submissions = [
    { id: 'SUB-1', requirementId: 'REQ-1', stage: 'Interview', stageHistory: [] },
    { id: 'SUB-2', requirementId: 'REQ-2', stage: 'Interview', stageHistory: [] },
    { id: 'SUB-3', stage: 'Interview', stageHistory: [] },
  ]
  const updated = advanceCandidateSubmissionsForPlacement(submissions, {
    requirementId: 'REQ-1', status: 'Offer Accepted', at: '2026-12-30T10:00:00.000Z', by: 'Recruiter',
  })
  assert.equal(updated[0].stage, 'Offer')
  assert.equal(updated[0].stageHistory.length, 1)
  assert.equal(updated[1], submissions[1])
  assert.equal(updated[2], submissions[2])
})

test('placement without a requirement ID does not alter legacy unlinked submissions', () => {
  const submissions = [{ id: 'SUB-1', stage: 'Interview' }, { id: 'SUB-2', requirementId: '', stage: 'Shortlisted' }]
  const updated = advanceCandidateSubmissionsForPlacement(submissions, { status: 'Joined', at: '2026-12-30T10:00:00.000Z' })
  assert.equal(updated, submissions)
})

test('unsupported placement states do not advance candidate submissions', () => {
  const submissions = [{ id: 'SUB-1', requirementId: 'REQ-1', stage: 'Interview' }]
  assert.equal(advanceCandidateSubmissionsForPlacement(submissions, { requirementId: 'REQ-1', status: 'Cancelled' }), submissions)
})

test('already synchronized candidate submissions are not duplicated in stage history', () => {
  const submissions = [{ id: 'SUB-1', requirementId: 'REQ-1', stage: 'Placed', stageHistory: [{ stage: 'Placed', at: 'prior' }] }]
  assert.equal(advanceCandidateSubmissionsForPlacement(submissions, { requirementId: 'REQ-1', status: 'Joined' }), submissions)
})
