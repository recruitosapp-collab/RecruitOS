import test from 'node:test'
import assert from 'node:assert/strict'
import { nextRequirementStatusAfterInterview } from '../src/interviewRequirementStatus.js'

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
