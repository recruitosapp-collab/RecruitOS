import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateAverageTimeToHire } from '../src/reportMetrics.js'

test('average time to hire uses joined placements with linked requirement dates', () => {
  const result = calculateAverageTimeToHire([
    { id: 'p1', status: 'Joined', requirementId: 'r1', joiningDate: '2026-01-31' },
    { id: 'p2', status: 'Joined', requirementId: 'r2', joiningDate: '2026-03-02' },
  ], [
    { id: 'r1', createdAt: '2026-01-01T10:00:00.000Z' },
    { id: 'r2', createdDate: '2026-01-01' },
  ])
  assert.deepEqual(result, { averageDays: 45, sampleSize: 2 })
})

test('average time to hire ignores unlinked, missing and non-joined placements', () => {
  const result = calculateAverageTimeToHire([
    { id: 'p1', status: 'Joined', joiningDate: '2026-01-31' },
    { id: 'p2', status: 'Joined', requirementId: 'missing', joiningDate: '2026-01-31' },
    { id: 'p3', status: 'Offer Extended', requirementId: 'r1', joiningDate: '2026-01-31' },
    { id: 'p4', status: 'Joined', requirementId: 'r1' },
  ], [{ id: 'r1', createdAt: '2026-01-01' }])
  assert.deepEqual(result, { averageDays: null, sampleSize: 0 })
})

test('average time to hire ignores invalid dates and negative intervals', () => {
  const result = calculateAverageTimeToHire([
    { status: 'Joined', requirementId: 'invalid', joiningDate: '2026-03-01' },
    { status: 'Joined', requirementId: 'future', joiningDate: '2026-01-01' },
    { status: 'Joined', requirementId: 'bad-end', joiningDate: '2026-02-31' },
  ], [
    { id: 'invalid', createdAt: 'not-a-date' },
    { id: 'future', createdAt: '2026-02-01' },
    { id: 'bad-end', createdAt: '2026-02-01' },
  ])
  assert.deepEqual(result, { averageDays: null, sampleSize: 0 })
})

test('average time to hire returns a placeholder-safe empty result for malformed inputs', () => {
  assert.deepEqual(calculateAverageTimeToHire(null, null), { averageDays: null, sampleSize: 0 })
})

test('average time to hire falls back when createdAt is present but invalid', () => {
  const result = calculateAverageTimeToHire([
    { status: 'Joined', requirementId: 'r1', joiningDate: '2026-01-31' },
  ], [
    { id: 'r1', createdAt: 'not-a-date', createdDate: '2026-01-01' },
  ])
  assert.deepEqual(result, { averageDays: 30, sampleSize: 1 })
})
