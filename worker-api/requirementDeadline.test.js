import test from 'node:test'
import assert from 'node:assert/strict'
import { requirementDeadline } from '../src/requirementDeadline.js'

test('prefers a valid explicit target date', () => {
  assert.equal(requirementDeadline({ dueDate: '2026-12-15', createdAt: 'invalid', tatDays: -1 }), '2026-12-15')
})

test('computes calendar-day deadlines across month and year boundaries in UTC', () => {
  assert.equal(requirementDeadline({ createdAt: '2026-12-30T19:30:00-05:00', tatDays: 3 }), '2027-01-02')
})

test('returns no deadline for invalid or impossible date-only values', () => {
  assert.equal(requirementDeadline({ createdAt: 'not-a-date', tatDays: 5 }), '')
  assert.equal(requirementDeadline({ dueDate: '2026-02-30', createdAt: '2026-02-01', tatDays: 5 }), '')
})

test('rejects negative, fractional, zero and unsafe TAT day counts', () => {
  for (const tatDays of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER]) {
    assert.equal(requirementDeadline({ createdAt: '2026-01-01', tatDays }), '')
  }
})

test('handles null and non-object requirement records safely', () => {
  assert.equal(requirementDeadline(null), '')
  assert.equal(requirementDeadline('invalid'), '')
  assert.equal(requirementDeadline([]), '')
})
