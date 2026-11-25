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

test('AI usage is bounded to twelve valid monthly buckets', () => {
  const months = Object.fromEntries(Array.from({ length: 13 }, (_, i) => {
    const year = 2025 + Math.floor(i / 12)
    const month = String((i % 12) + 1).padStart(2, '0')
    const key = year + '-' + month
    return [key, { creditsUsed: 1, byTask: {} }]
  }))
  const result = recordAiCreditUsage({ aiUsageMonthly: months }, 'jd', '2026-11', new Date('2026-11-20T00:00:00.000Z'))
  assert.equal(Object.keys(result.aiUsageMonthly).length, 12)
  assert.equal(result.aiUsageMonthly['2025-01'], undefined)
  assert.equal(result.aiUsageMonthly['2025-02'], undefined)
  assert.equal(result.aiUsageMonthly['2026-11'].creditsUsed, 1)
})

test('monthly usage rejects malformed calendar buckets and corrupted counts', () => {
  for (const month of ['2026-1', '2026-00', '2026-13', '0000-11', '26-11', '', null]) {
    assert.throws(() => normalizeAiMonthlyUsage({}, month), /valid YYYY-MM/)
    assert.throws(() => recordAiCreditUsage({}, 'cv', month), /valid YYYY-MM/)
  }
  assert.throws(() => normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { creditsUsed: 0.5 } } }, '2026-11'), /safe integer/)
  assert.throws(() => normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { creditsUsed: 'not-a-number' } } }, '2026-11'), /safe integer/)
  assert.throws(() => normalizeAiMonthlyUsage({ aiUsageMonthly: { '2026-11': { creditsUsed: null } } }, '2026-11'), /safe integer/)
})

test('AI usage rejects invalid task names, timestamps and counter overflow', () => {
  assert.throws(() => recordAiCreditUsage({}, '', '2026-11'), /task/)
  assert.throws(() => recordAiCreditUsage({}, 'x'.repeat(51), '2026-11'), /task/)
  assert.throws(() => recordAiCreditUsage({}, 'cv', '2026-11', 'not-a-date'), /timestamp/)
  assert.throws(() => getAiUsageMonth(new Date('invalid')), /valid Date/)
  assert.throws(() => getAiUsageMonth(new Date('0000-11-01T00:00:00.000Z')), /supported calendar range/)
  assert.throws(() => recordAiCreditUsage({ aiUsageMonthly: { '2026-11': { creditsUsed: Number.MAX_SAFE_INTEGER } } }, 'cv', '2026-11'), /safe integer range/)
  assert.throws(() => recordAiCreditUsage({ aiUsageMonthly: { '2026-11': { creditsUsed: 0, byTask: { cv: Number.MAX_SAFE_INTEGER } } } }, 'cv', '2026-11'), /safe integer range/)
})

test('AI credit limit accounts for concurrent reservations and supports explicit unlimited', () => {
  assert.equal(evaluateAiCreditLimit(50, 49, 0).allowed, true)
  assert.equal(evaluateAiCreditLimit(50, 49, 1).allowed, false)
  assert.equal(evaluateAiCreditLimit(50, 50, 0).allowed, false)
  assert.equal(evaluateAiCreditLimit(null, 500, 2).allowed, true)
  assert.equal(evaluateAiCreditLimit(50, -1, 0).allowed, false)
})

test('malformed plan limits and fractional usage fail closed instead of becoming unlimited', () => {
  for (const limit of [undefined, 'not-a-limit', '', -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const result = evaluateAiCreditLimit(limit, 0, 0)
    assert.equal(result.allowed, false)
    assert.equal(result.valid, false)
  }
  assert.equal(evaluateAiCreditLimit(50, 0.5, 0).allowed, false)
  assert.equal(evaluateAiCreditLimit(50, 0, 0.5).allowed, false)
  assert.equal(evaluateAiCreditLimit('50', '49', '1').allowed, false)
  assert.equal(evaluateAiCreditLimit('50', '49', '0').allowed, true)
})
