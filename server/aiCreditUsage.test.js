import test from 'node:test'
import assert from 'node:assert/strict'
import { getAiUsageMonth, normalizeAiMonthlyUsage, recordAiCreditUsage, evaluateAiCreditLimit } from './aiCreditUsage.js'

test('AI monthly usage uses UTC month buckets and defaults to zero', () => {
  assert.equal(getAiUsageMonth(new Date('2026-11-30T23:59:59.000Z')), '2026-11')
  assert.deepEqual(normalizeAiMonthlyUsage({}, '2026-11'), { month: '2026-11', creditsUsed: 0, byTask: {}, updatedAt: null })
})

test('successful AI usage increments credits and task counters immutably', () => {
  const billing = { planId: 'free', aiUsageMonthly: { '2026-10': { creditsUsed: 5, byTask: { cv: 4, email: 1 } } } }
  const next = recordAiCreditUsage(billing, 'cv', '2026-11', new Date('2026-11-20T10:00:00.000Z'))
  assert.equal(normalizeAiMonthlyUsage(next, '2026-11').creditsUsed, 1)
  assert.equal(normalizeAiMonthlyUsage(next, '2026-11').byTask.cv, 1)
  assert.equal(normalizeAiMonthlyUsage(next, '2026-10').creditsUsed, 5)
  assert.equal(billing.aiUsageMonthly['2026-11'], undefined)
})

test('AI usage is bounded to twelve monthly buckets', () => {
  const months = Object.fromEntries(Array.from({ length: 12 }, (_, i) => {
    const month = '2026-' + String(i + 1).padStart(2, '0')
    return [month, { creditsUsed: 1, byTask: {} }]
  }))
  const result = recordAiCreditUsage({ aiUsageMonthly: months }, 'jd', '2027-01', new Date('2027-01-20T00:00:00.000Z'))
  assert.equal(Object.keys(result.aiUsageMonthly).length, 12)
  assert.equal(result.aiUsageMonthly['2026-01'], undefined)
})

test('AI monthly usage rejects malformed calendar month buckets', () => {
  for (const month of ['2026-00', '2026-13', '2026-1', '26-01', '2026-01-extra', '', null]) {
    assert.throws(() => normalizeAiMonthlyUsage({}, month), {
      name: 'TypeError',
      message: 'AI usage month must be a valid YYYY-MM calendar month',
    })
    assert.throws(() => recordAiCreditUsage({}, 'cv', month), TypeError)
  }
  assert.equal(normalizeAiMonthlyUsage({}, '2026-02').month, '2026-02')
})

test('AI credit limit accounts for concurrent reservations and supports unlimited', () => {
  assert.equal(evaluateAiCreditLimit(50, 49, 0).allowed, true)
  assert.equal(evaluateAiCreditLimit(50, 49, 1).allowed, false)
  assert.equal(evaluateAiCreditLimit(50, 50, 0).allowed, false)
  assert.equal(evaluateAiCreditLimit(null, 500, 2).allowed, true)
  assert.equal(evaluateAiCreditLimit(50, -1, 0).allowed, false)
})

test('AI credit limit fails closed for malformed configured limits', () => {
  for (const invalidLimit of [undefined, Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5, '50', 'invalid']) {
    const result = evaluateAiCreditLimit(invalidLimit, 0, 0)
    assert.equal(result.allowed, false, 'Expected invalid limit ' + String(invalidLimit) + ' to be denied')
    assert.equal(result.limit, null)
    assert.equal(result.remaining, null)
  }
  assert.equal(evaluateAiCreditLimit(0, 0, 0).allowed, false)
  assert.equal(evaluateAiCreditLimit(null, 500, 2).allowed, true)
})

test('AI monthly usage rejects malformed persisted credits instead of resetting them to zero', () => {
  const invalidValues = [-1, Number.NaN, Number.POSITIVE_INFINITY, 'invalid', '', null, true]
  for (const creditsUsed of invalidValues) {
    const billing = { aiUsageMonthly: { '2026-11': { creditsUsed } } }
    assert.throws(() => normalizeAiMonthlyUsage(billing, '2026-11'), {
      name: 'TypeError',
      message: 'AI monthly usage creditsUsed must be a non-negative finite number',
    })
    assert.throws(() => recordAiCreditUsage(billing, 'cv', '2026-11'), TypeError)
  }
  assert.equal(normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { creditsUsed: '7' } } }, '2026-11').creditsUsed, 7)
  assert.equal(normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': {} } }, '2026-11').creditsUsed, 0)
  assert.throws(() => normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': null } }, '2026-11'), {
    name: 'TypeError',
    message: 'AI monthly usage bucket must be an object',
  })
})

test('AI monthly usage rejects malformed per-task counters instead of hiding them', () => {
  const invalidValues = [-1, Number.NaN, Number.POSITIVE_INFINITY, 'invalid', '', null, true, 1.5]
  for (const count of invalidValues) {
    const billing = { aiUsageMonthly: { '2026-11': { creditsUsed: 3, byTask: { cv: count } } } }
    assert.throws(() => normalizeAiMonthlyUsage(billing, '2026-11'), {
      name: 'TypeError',
      message: 'AI monthly usage task counters must be non-negative safe integers',
    })
    assert.throws(() => recordAiCreditUsage(billing, 'cv', '2026-11'), TypeError)
  }
  assert.throws(() => normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { byTask: null } } }, '2026-11'), {
    name: 'TypeError',
    message: 'AI monthly usage byTask must be an object',
  })
  assert.throws(() => normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { byTask: [] } } }, '2026-11'), TypeError)
  assert.deepEqual(normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { byTask: { cv: '4', email: 2 } } } }, '2026-11').byTask, { cv: 4, email: 2 })
  assert.deepEqual(normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': {} } }, '2026-11').byTask, {})
})

test('AI monthly usage preserves special task names as own counters without prototype mutation', () => {
  const byTask = JSON.parse('{"__proto__":2,"constructor":3,"prototype":4}')
  const normalized = normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { creditsUsed: 9, byTask } } }, '2026-11')
  assert.equal(Object.getPrototypeOf(normalized.byTask), Object.prototype)
  assert.equal(Object.hasOwn(normalized.byTask, '__proto__'), true)
  assert.equal(normalized.byTask.__proto__, 2)
  assert.equal(normalized.byTask.constructor, 3)
  assert.equal(normalized.byTask.prototype, 4)
  assert.deepEqual(normalized.byTask, byTask)
})
