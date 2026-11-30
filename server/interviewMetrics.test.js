import test from 'node:test'
import assert from 'node:assert/strict'
import { scheduledInterviewsInPeriod } from '../src/interviewMetrics.js'

test('scheduled interview metric includes only scheduled rows inside the date window', () => {
  const seen = []
  const rows = scheduledInterviewsInPeriod([
    { id: 'inside', status: 'Scheduled', date: '2026-11-30' },
    { id: 'lowercase', status: ' scheduled ', scheduledAt: '2026-11-29' },
    { id: 'outside', status: 'Scheduled', interviewDate: '2026-12-01' },
    { id: 'completed', status: 'Completed', date: '2026-11-30' },
    { id: 'cancelled', status: 'Cancelled', date: '2026-11-30' },
  ], (date) => {
    seen.push(date)
    return date >= '2026-11-29' && date <= '2026-11-30'
  })
  assert.deepEqual(rows.map((item) => item.id), ['inside', 'lowercase'])
  assert.deepEqual(seen, ['2026-11-30', '2026-11-29', '2026-12-01'])
})

test('scheduled interviews without a usable date are not counted, including all-time views', () => {
  const rows = scheduledInterviewsInPeriod([
    { id: 'missing', status: 'Scheduled' },
    { id: 'empty', status: 'Scheduled', date: '' },
    { id: 'fallback', status: 'Scheduled', scheduledAt: '2026-11-30' },
  ])
  assert.deepEqual(rows.map((item) => item.id), ['fallback'])
})

test('non-array interview input is safe', () => {
  assert.deepEqual(scheduledInterviewsInPeriod(null), [])
})
