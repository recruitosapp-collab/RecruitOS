import test from 'node:test'
import assert from 'node:assert/strict'
import { hasFeature, isWithinLimit, resolveEntitlements, getDraftPlan } from './billingPlans.js'
import {
  evaluateActiveJobLimit,
  evaluateSeatLimit,
  getLimitStatus,
  isModuleEnabled,
  resolveWorkspaceEntitlements,
} from './entitlementService.js'

test('unknown modules fail closed while explicitly included modules remain available', () => {
  const free = resolveWorkspaceEntitlements({ billing: { planId: 'free' } }).entitlements
  assert.equal(isModuleEnabled(free, 'Documents'), true)
  assert.equal(isModuleEnabled(free, 'AI Assistant'), true)
  assert.equal(isModuleEnabled(free, 'Vendors'), false)
  assert.equal(isModuleEnabled(free, 'Unknown Module'), false)
  assert.equal(isModuleEnabled(free, 'toString'), false)
})

test('feature checks reject unknown feature keys and unknown minimum levels', () => {
  const growth = resolveEntitlements(getDraftPlan('growth'))
  assert.equal(hasFeature(growth, 'vendorManagement'), true)
  assert.equal(hasFeature(growth, 'vendorManagement', 'not-a-level'), false)
  assert.equal(hasFeature(growth, 'missingFeature'), false)
  assert.equal(hasFeature(growth, 'toString'), false)
  assert.equal(hasFeature(growth, '__proto__'), false)
})

test('missing entitlement limits fail closed instead of being interpreted as unlimited', () => {
  assert.equal(isWithinLimit({ limits: {} }, 'seats', 0), false)
  assert.equal(isWithinLimit({ limits: { seats: undefined } }, 'seats', 0), false)
  assert.equal(isWithinLimit({ limits: { seats: null } }, 'seats', 1000), true)
  assert.equal(isWithinLimit({ limits: { seats: null } }, 'seats', Number.NaN), false)
})

test('limit helper rejects negative, fractional, unsafe and malformed values', () => {
  for (const usage of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '', '1.5', '01']) {
    assert.equal(isWithinLimit({ limits: { seats: 5 } }, 'seats', usage), false)
  }
  for (const limit of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '', '1.5', '01']) {
    assert.equal(isWithinLimit({ limits: { seats: limit } }, 'seats', 0), false)
  }
})

test('seat limit denies increases when the limit is missing but preserves reductions', () => {
  const missing = { limits: {} }
  assert.equal(evaluateSeatLimit(missing, 1, 2).allowed, false)
  assert.equal(evaluateSeatLimit(missing, 1, 2).reason, 'LIMIT_CONFIGURATION_INVALID')
  assert.equal(evaluateSeatLimit(missing, 1, 1).allowed, true)
  assert.equal(evaluateSeatLimit(missing, 2, 1).allowed, true)
})

test('seat limit accepts only an explicit null as unlimited', () => {
  assert.equal(evaluateSeatLimit({ limits: { seats: null } }, 1, 100).allowed, true)
  assert.equal(evaluateSeatLimit({ limits: { seats: undefined } }, 1, 2).allowed, false)
  assert.equal(evaluateSeatLimit({ limits: { seats: -1 } }, 1, 2).allowed, false)
  assert.equal(evaluateSeatLimit({ limits: { seats: 1.5 } }, 1, 2).allowed, false)
  assert.equal(evaluateSeatLimit({ limits: { seats: '01' } }, 1, 2).allowed, false)
})

test('seat limit rejects invalid usage counts but permits valid no-growth operations', () => {
  for (const usage of [-1, 1.5, Number.NaN, '', '1.5']) {
    assert.equal(evaluateSeatLimit({ limits: { seats: 5 } }, usage, 2).allowed, false)
  }
  assert.equal(evaluateSeatLimit({ limits: { seats: 5 } }, 2, 2).allowed, true)
})

test('active-job limit denies increases when missing and preserves reductions', () => {
  const current = [{ id: '1', status: 'Open' }]
  const next = [...current, { id: '2', status: 'Open' }]
  assert.equal(evaluateActiveJobLimit({ limits: {} }, current, next).allowed, false)
  assert.equal(evaluateActiveJobLimit({ limits: {} }, current, current).allowed, true)
  assert.equal(evaluateActiveJobLimit({ limits: {} }, next, current).allowed, true)
})

test('active-job limit treats only explicit null as unlimited', () => {
  const current = [{ id: '1', status: 'Open' }]
  const next = [...current, { id: '2', status: 'Open' }]
  assert.equal(evaluateActiveJobLimit({ limits: { activeJobs: null } }, current, next).allowed, true)
  assert.equal(evaluateActiveJobLimit({ limits: { activeJobs: undefined } }, current, next).allowed, false)
  assert.equal(evaluateActiveJobLimit({ limits: { activeJobs: -1 } }, current, next).allowed, false)
})

test('limit status distinguishes missing configuration from explicit unlimited values', () => {
  const status = getLimitStatus(
    { limits: { seats: undefined, activeJobs: null, storageBytes: 10 } },
    { seats: 0, activeJobs: 100, storageBytes: 5 },
  )
  assert.equal(status.seats.configurationValid, false)
  assert.equal(status.seats.unlimited, false)
  assert.equal(status.seats.withinLimit, null)
  assert.equal(status.seats.canAdd, false)
  assert.equal(status.activeJobs.unlimited, true)
  assert.equal(status.activeJobs.canAdd, true)
  assert.equal(status.storageBytes.remaining, 5)
  assert.equal(status.storageBytes.canAdd, true)
})

test('limit status fails closed for invalid or unavailable usage', () => {
  const status = getLimitStatus(
    { limits: { seats: 5, activeJobs: 10 } },
    { seats: -1, activeJobs: null },
  )
  assert.equal(status.seats.current, null)
  assert.equal(status.seats.withinLimit, null)
  assert.equal(status.seats.canAdd, false)
  assert.equal(status.activeJobs.canAdd, false)
})
test('limit status safely preserves hostile own keys without changing its prototype', () => {
  const limits = JSON.parse('{"__proto__":2,"seats":1}')
  const status = getLimitStatus({ limits }, { seats: 0 })
  assert.equal(Object.hasOwn(status, '__proto__'), true)
  assert.equal(Object.getPrototypeOf(status), Object.prototype)
  assert.equal(status.__proto__.configurationValid, true)
})