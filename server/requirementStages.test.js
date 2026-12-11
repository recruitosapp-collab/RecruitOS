import assert from 'node:assert/strict'
import test from 'node:test'
import { selectableInterviewRequirements } from '../src/requirementStages.js'

const requirements = [
  { id: 'draft', status: 'Draft' },
  { id: 'pending', status: 'Pending Approval' },
  { id: 'active', status: 'Active' },
  { id: 'progress', status: 'In Progress' },
  { id: 'submitted', status: 'Candidates Submitted' },
  { id: 'interview', status: 'Interview' },
  { id: 'offer', status: 'Offer' },
  { id: 'legacy', status: '' },
  { id: 'closed', status: 'Closed' },
  { id: 'filled', status: 'Filled' },
  { id: 'cancelled', status: 'Cancelled' },
  { id: 'hold', status: 'On Hold' },
  { id: 'inactive', status: 'Inactive' },
]

test('interview requirement selector includes every non-terminal hiring status', () => {
  assert.deepEqual(
    selectableInterviewRequirements(requirements).map((item) => item.id),
    ['draft', 'pending', 'active', 'progress', 'submitted', 'interview', 'offer', 'legacy'],
  )
})

test('interview requirement selector excludes terminal, paused and inactive requirements case-insensitively', () => {
  const terminal = [
    { id: 'a', status: 'closed' },
    { id: 'b', status: 'FILLED' },
    { id: 'c', status: 'Cancelled' },
    { id: 'd', status: 'on-hold' },
    { id: 'e', status: 'inactive' },
  ]
  assert.deepEqual(selectableInterviewRequirements(terminal), [])
})

test('keeps the existing selected requirement visible when it later becomes closed', () => {
  const selected = selectableInterviewRequirements(requirements, 'closed')
  assert.ok(selected.some((item) => item.id === 'closed'))
  assert.ok(!selected.some((item) => item.id === 'filled'))
})

test('returns an empty list for malformed requirement collections', () => {
  assert.deepEqual(selectableInterviewRequirements(null), [])
  assert.deepEqual(selectableInterviewRequirements({ id: 'not-an-array' }), [])
})
