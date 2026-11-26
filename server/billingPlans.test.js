import test from 'node:test'
import assert from 'node:assert/strict'
import { DRAFT_PLAN_CATALOGUE, getDraftPlan, resolveEntitlements, hasFeature, isWithinLimit } from './billingPlans.js'

test('draft catalogue includes five proposed tiers and values', () => {
  assert.deepEqual(DRAFT_PLAN_CATALOGUE.map((plan) => plan.id), ['free', 'starter', 'growth', 'professional', 'enterprise'])
  assert.equal(getDraftPlan('starter').monthlyPriceInr, 799)
  assert.equal(getDraftPlan('growth').limits.seats, 5)
  assert.equal(getDraftPlan('enterprise').limits.seats, null)
  assert.equal(getDraftPlan('missing'), null)
})

test('entitlement resolution applies workspace overrides without mutating plan', () => {
  const starter = getDraftPlan('starter')
  const resolved = resolveEntitlements(starter, { limits: { seats: 4 }, features: { vendorManagement: true }, includedAiCredits: 300 })
  assert.equal(resolved.limits.seats, 4)
  assert.equal(resolved.limits.activeJobs, 10)
  assert.equal(resolved.features.vendorManagement, true)
  assert.equal(resolved.includedAiCredits, 300)
  assert.equal(starter.limits.seats, 2)
})

test('feature access recognizes booleans and ordered capability levels', () => {
  const entitlements = resolveEntitlements(getDraftPlan('growth'))
  assert.equal(hasFeature(entitlements, 'vendorManagement'), true)
  assert.equal(hasFeature(entitlements, 'automation', 'basic'), true)
  assert.equal(hasFeature(entitlements, 'automation', 'advanced'), false)
  assert.equal(hasFeature(entitlements, 'replacementTracking', 'advanced'), false)
  assert.equal(hasFeature(entitlements, 'missingFeature'), false)
})

test('limit helper treats null as unlimited and rejects at the cap', () => {
  const entitlements = resolveEntitlements(getDraftPlan('free'))
  assert.equal(isWithinLimit(entitlements, 'seats', 0), true)
  assert.equal(isWithinLimit(entitlements, 'seats', 1), false)
  assert.equal(isWithinLimit(entitlements, 'activeJobs', 2), true)
  assert.equal(isWithinLimit(entitlements, 'activeJobs', 3), false)
  assert.equal(isWithinLimit(resolveEntitlements(getDraftPlan('enterprise')), 'seats', 500), true)
})

test('explicit null AI credit override remains unlimited while omitted override inherits plan', () => {
  const starter = getDraftPlan('starter')
  assert.equal(resolveEntitlements(starter).includedAiCredits, 200)
  assert.equal(resolveEntitlements(starter, { includedAiCredits: null }).includedAiCredits, null)
  assert.equal(resolveEntitlements(starter, { includedAiCredits: 0 }).includedAiCredits, 0)
})

test('limit helper fails closed for missing, negative, fractional, malformed and unsafe values', () => {
  const free = resolveEntitlements(getDraftPlan('free'))
  assert.equal(isWithinLimit(free, 'seats', null), false)
  assert.equal(isWithinLimit(free, 'seats', ''), false)
  assert.equal(isWithinLimit(free, 'seats', -1), false)
  assert.equal(isWithinLimit(free, 'seats', 0.5), false)
  assert.equal(isWithinLimit(free, 'seats', '01'), false)
  assert.equal(isWithinLimit(free, 'seats', Number.MAX_SAFE_INTEGER + 1), false)
  assert.equal(isWithinLimit({ limits: { seats: undefined } }, 'seats', 0), false)
  assert.equal(isWithinLimit({ limits: { seats: -1 } }, 'seats', 0), false)
  assert.equal(isWithinLimit({ limits: { seats: 1.5 } }, 'seats', 0), false)
  assert.equal(isWithinLimit({ limits: { seats: 'not-a-limit' } }, 'seats', 0), false)
  assert.equal(isWithinLimit({ limits: { seats: null } }, 'seats', 500), true)
})
