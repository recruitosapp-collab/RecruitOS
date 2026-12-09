import test from 'node:test'
import assert from 'node:assert/strict'
import { dedupeRecentActivities } from '../src/recentActivity.js'

test('recent activity removes exact duplicates and sorts newest first', () => {
  const duplicate = { id: 'ACT-1', title: 'Candidate updated', detail: 'Asha · Screening', at: '2026-11-30T10:00:00.000Z' }
  const rows = dedupeRecentActivities([
    { id: 'ACT-0', title: 'Older', detail: 'Old record', at: '2026-11-29T10:00:00.000Z' },
    duplicate,
    { ...duplicate },
    { id: 'ACT-2', title: 'Newer', detail: 'New record', at: '2026-11-30T11:00:00.000Z' },
  ])
  assert.deepEqual(rows.map((item) => item.id), ['ACT-2', 'ACT-1', 'ACT-0'])
})

test('recent activity ignores invalid timestamps and keeps distinct details', () => {
  const rows = dedupeRecentActivities([
    { id: 'ACT-1', title: 'Candidate updated', detail: 'Screening', at: '2026-11-30T10:00:00Z' },
    { id: 'ACT-1', title: 'Candidate updated', detail: 'Interview', at: '2026-11-30T10:00:00Z' },
    { id: 'ACT-2', title: 'Invalid', detail: 'Bad timestamp', at: 'not-a-date' },
    { id: 'ACT-3', title: 'Missing timestamp', detail: 'No time' },
  ])
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((item) => item.detail), ['Screening', 'Interview'])
})

test('recent activity honors a non-negative integer limit and defaults invalid limits to five', () => {
  const items = Array.from({ length: 7 }, (_, index) => ({
    id: String(index),
    title: 'Activity',
    detail: String(index),
    at: new Date(Date.UTC(2026, 10, 30, 10, index)).toISOString(),
  }))
  assert.equal(dedupeRecentActivities(items, 3).length, 3)
  assert.equal(dedupeRecentActivities(items, 0).length, 0)
  assert.equal(dedupeRecentActivities(items, -1).length, 5)
})
