import test from 'node:test'
import assert from 'node:assert/strict'
import { canSyncInterviewRequirement, isInterviewRequirementSelectable, nextRequirementStatusAfterInterview } from '../src/interviewRequirementStatus.js'

test('scheduling an interview advances an active requirement to Interview', () => {
  assert.equal(nextRequirementStatusAfterInterview({ status: 'Active' }, { candidateStatus: 'Interview' }), 'Interview')
})

test('scheduling an interview advances an in-progress or submitted requirement to Interview', () => {
  assert.equal(nextRequirementStatusAfterInterview({ status: 'In Progress' }, { candidateStatus: 'Interview' }), 'Interview')
  assert.equal(nextRequirementStatusAfterInterview({ status: 'Candidates Submitted' }, { candidateStatus: 'Interview' }), 'Interview')
})

test('positive interview feedback advances active or submitted requirements to In Progress', () => {
  assert.equal(nextRequirementStatusAfterInterview({ status: 'Active' }, { targetStage: 'Shortlisted' }), 'In Progress')
  assert.equal(nextRequirementStatusAfterInterview({ status: 'Candidates Submitted' }, { targetStage: 'Shortlisted' }), 'In Progress')
})

test('interview updates do not regress Interview, Offer, Filled or closed requirements', () => {
  for (const status of ['Interview', 'Offer', 'Filled', 'Closed', 'On Hold']) {
    assert.equal(nextRequirementStatusAfterInterview({ status }, { candidateStatus: 'Interview', targetStage: 'Shortlisted' }), null)
  }
})

test('negative feedback does not change requirement status', () => {
  assert.equal(nextRequirementStatusAfterInterview({ status: 'Interview' }, { targetStage: 'Rejected' }), null)
})

test('missing requirement or status is a no-op', () => {
  assert.equal(nextRequirementStatusAfterInterview(null, { candidateStatus: 'Interview' }), null)
  assert.equal(nextRequirementStatusAfterInterview({}, { candidateStatus: 'Interview' }), null)
})

test('interview requirement selector allows active and in-flight requirements', () => {
  for (const status of ['Active', 'In Progress', 'Candidates Submitted']) {
    assert.equal(isInterviewRequirementSelectable({ id: 1, status }), true)
  }
})

test('interview requirement selector preserves the currently selected terminal requirement for editing only', () => {
  assert.equal(isInterviewRequirementSelectable({ id: 7, status: 'Filled' }, '7'), true)
  assert.equal(isInterviewRequirementSelectable({ id: 8, status: 'Filled' }, '7'), false)
  assert.equal(isInterviewRequirementSelectable({ id: 9, status: 'Closed' }), false)
})

test('interview requirement selector rejects missing requirements and unknown statuses', () => {
  assert.equal(isInterviewRequirementSelectable(null), false)
  assert.equal(isInterviewRequirementSelectable({ id: 1, status: 'Unknown' }), false)
})


test('requirement lifecycle synchronization requires the Requirements module permission', () => {
  assert.equal(canSyncInterviewRequirement({ permissions: { modules: ['Interviews', 'Requirements'] } }), true)
  assert.equal(canSyncInterviewRequirement({ permissions: { modules: ['Interviews', 'Candidates'] } }), false)
  assert.equal(canSyncInterviewRequirement({ permissions: { modules: [] } }), false)
  assert.equal(canSyncInterviewRequirement(null), false)
})
