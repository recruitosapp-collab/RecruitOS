import test from 'node:test'
import assert from 'node:assert/strict'
import { isValidRetentionDate } from '../src/retentionDates.js'

test('accepts canonical calendar dates and leap days', () => {
  assert.equal(isValidRetentionDate('2026-11-26'), true)
  assert.equal(isValidRetentionDate('2024-02-29'), true)
  assert.equal(isValidRetentionDate('2000-02-29'), true)
})

test('rejects impossible calendar dates', () => {
  for (const value of ['2023-02-29', '1900-02-29', '2026-04-31', '2000-99-99', '2026-00-10', '2026-12-00']) {
    assert.equal(isValidRetentionDate(value), false, value)
  }
})

test('accepts valid four-digit ISO years below 0100 without Date.UTC remapping', () => {
  assert.equal(isValidRetentionDate('0001-01-01'), true)
  assert.equal(isValidRetentionDate('0099-12-31'), true)
})

test('rejects non-canonical and non-string values', () => {
  for (const value of [null, undefined, 20261126, '', '2026-1-01', ' 2026-01-01', '2026-01-01T00:00:00Z']) {
    assert.equal(isValidRetentionDate(value), false)
  }
})
