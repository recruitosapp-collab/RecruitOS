import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceRequirementStatus } from './requirementStatus.js'

test('candidate stages advance the aggregate requirement status monotonically', () => {
  assert.equal(advanceRequirementStatus('Active','Candidates Submitted'),'Candidates Submitted')
  assert.equal(advanceRequirementStatus('In Progress','Interview'),'Interview')
  assert.equal(advanceRequirementStatus('Interview','Offer'),'Offer')
  assert.equal(advanceRequirementStatus('Offer','Filled'),'Filled')
})

test('moving an individual candidate backwards does not downgrade the requirement', () => {
  assert.equal(advanceRequirementStatus('Interview','In Progress'),'Interview')
  assert.equal(advanceRequirementStatus('Offer','Candidates Submitted'),'Offer')
  assert.equal(advanceRequirementStatus('Filled','Offer'),'Filled')
})

test('holds, closed and cancelled requirements remain unchanged by candidate-stage updates', () => {
  assert.equal(advanceRequirementStatus('On Hold','Interview'),'On Hold')
  assert.equal(advanceRequirementStatus('Closed','Offer'),'Closed')
  assert.equal(advanceRequirementStatus('Cancelled','Filled'),'Cancelled')
})

test('unknown stages and unknown current statuses fail closed', () => {
  assert.equal(advanceRequirementStatus('Active','Rejected'),'Active')
  assert.equal(advanceRequirementStatus('Legacy Status','Interview'),'Legacy Status')
})
