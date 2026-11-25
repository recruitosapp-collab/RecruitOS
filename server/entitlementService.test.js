import test from 'node:test'
import { startTrial } from './subscriptionLifecycle.js'
import assert from 'node:assert/strict'
import { evaluateActiveJobLimit, evaluateSeatLimit, getFeatureAccess, isModuleEnabled, getLimitStatus, getPublicDraftPlans, resolveWorkspaceEntitlements } from './entitlementService.js'

test('workspace defaults to Free entitlements without changing existing settings', () => {
  const settings = { workspace: 'Example' }
  const resolved = resolveWorkspaceEntitlements(settings)
  assert.equal(resolved.plan.id, 'free')
  assert.equal(resolved.entitlements.limits.seats, 1)
  assert.equal(resolved.entitlements.includedAiCredits, 50)
  assert.deepEqual(settings, { workspace: 'Example' })
})

test('workspace plan selection resolves known draft plan', () => {
  const resolved = resolveWorkspaceEntitlements({ billing: { planId: 'growth' } })
  assert.equal(resolved.plan.id, 'growth')
  assert.equal(resolved.entitlements.limits.activeJobs, 30)
  assert.equal(resolved.entitlements.features.vendorManagement, 'full')
})

test('unknown plan falls back safely to Free', () => {
  const resolved = resolveWorkspaceEntitlements({ billingPlanId: 'invalid-plan' })
  assert.equal(resolved.plan.id, 'free')
})

test('workspace overrides merge without mutating draft catalogue', () => {
  const resolved = resolveWorkspaceEntitlements({
    billing: { planId: 'starter', entitlementOverrides: { limits: { seats: 4 }, features: { automation: true }, includedAiCredits: 25 } },
  })
  assert.equal(resolved.entitlements.limits.seats, 4)
  assert.equal(resolved.entitlements.features.automation, true)
  assert.equal(resolved.entitlements.includedAiCredits, 25)
  assert.equal(resolved.plan.limits.seats, 2)
})

test('public catalogue excludes Enterprise custom plan', () => {
  const plans = getPublicDraftPlans()
  assert.deepEqual(plans.map((plan) => plan.id), ['free', 'starter', 'growth', 'professional'])
})

test('module plan access treats included modules as enabled and gated modules by entitlement', () => {
  const free = resolveWorkspaceEntitlements({ billing: { planId: 'free' } }).entitlements
  assert.equal(isModuleEnabled(free, 'Dashboard'), true)
  assert.equal(isModuleEnabled(free, 'Documents'), true)
  assert.equal(isModuleEnabled(free, 'Vendors'), false)
  const growth = resolveWorkspaceEntitlements({ billing: { planId: 'growth' } }).entitlements
  assert.equal(isModuleEnabled(growth, 'Vendors'), true)
})

test('feature access summary maps workspace modules to plan features', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'free' } })
  const access = getFeatureAccess(entitlements)
  assert.equal(access['Leads & CRM'].enabled, true)
  assert.equal(access.Vendors.enabled, false)
  assert.equal(access.Documents.enabled, true)
})

test('limit status reports current, remaining, and whether a new record can be added', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'free' } })
  const status = getLimitStatus(entitlements, { seats: 1, activeJobs: 2, storageBytes: 0 })
  assert.equal(status.seats.withinLimit, true)
  assert.equal(status.seats.canAdd, false)
  assert.equal(status.activeJobs.remaining, 1)
  assert.equal(status.activeJobs.canAdd, true)
})

test('unlimited limits remain unlimited and invalid usage fails closed', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'enterprise' } })
  const status = getLimitStatus(entitlements, { seats: -1, storageBytes: null })
  assert.equal(status.seats.unlimited, true)
  assert.equal(status.seats.canAdd, false)
  assert.equal(status.storageBytes.current, null)
  assert.equal(status.storageBytes.withinLimit, null)
  assert.equal(status.storageBytes.canAdd, false)
})


test('active job limit blocks only increases beyond the cap', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'free' } })
  const current = [{ id: '1', status: 'Open' }, { id: '2', status: 'Open' }, { id: '3', status: 'Open' }]
  const atLimit = evaluateActiveJobLimit(entitlements, current, current)
  assert.equal(atLimit.allowed, true)
  const next = [...current, { id: '4', status: 'Open' }]
  const over = evaluateActiveJobLimit(entitlements, current, next)
  assert.equal(over.allowed, false)
  assert.equal(over.exceeded, true)
  assert.equal(over.current, 3)
  assert.equal(over.next, 4)
})

test('active job limit allows reductions and status changes that reduce active usage', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'free' } })
  const current = Array.from({ length: 4 }, (_, index) => ({ id: String(index), status: 'Open' }))
  const next = current.map((item, index) => index === 0 ? { ...item, status: 'Filled' } : item)
  assert.equal(evaluateActiveJobLimit(entitlements, current, next).allowed, true)
})

test('active job limit is unlimited for Enterprise', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'enterprise' } })
  const requirements = Array.from({ length: 150 }, (_, index) => ({ id: String(index), status: 'Open' }))
  assert.equal(evaluateActiveJobLimit(entitlements, requirements, requirements).allowed, true)
})


test('seat limit blocks increases beyond the plan cap', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'free' } })
  assert.equal(evaluateSeatLimit(entitlements, 1, 1).allowed, true)
  const result = evaluateSeatLimit(entitlements, 1, 2)
  assert.equal(result.allowed, false)
  assert.equal(result.exceeded, true)
  assert.equal(result.limit, 1)
})

test('seat limit allows deactivation and unlimited Enterprise seats', () => {
  const free = resolveWorkspaceEntitlements({ billing: { planId: 'free' } }).entitlements
  assert.equal(evaluateSeatLimit(free, 2, 1).allowed, true)
  const enterprise = resolveWorkspaceEntitlements({ billing: { planId: 'enterprise' } }).entitlements
  assert.equal(evaluateSeatLimit(enterprise, 20, 21).allowed, true)
})

test('seat limit helper fails closed for invalid usage', () => {
  const { entitlements } = resolveWorkspaceEntitlements({ billing: { planId: 'free' } })
  assert.equal(evaluateSeatLimit(entitlements, 'unknown', 2).allowed, false)
})

test('trial subscription resolves paid-feature entitlements while active', () => {
  const trial = startTrial({}, 'growth', new Date('2026-11-20T10:00:00.000Z')).subscription
  const resolved = resolveWorkspaceEntitlements({ billing: { subscription: trial, planId: 'growth' } }, new Date('2026-11-25T10:00:00.000Z'))
  assert.equal(resolved.subscription.status, 'trialing')
  assert.equal(resolved.plan.id, 'growth')
  assert.equal(resolved.entitlements.limits.activeJobs, 30)
})

test('expired trial resolves to Free entitlements without deleting trial history', () => {
  const trial = startTrial({}, 'professional', new Date('2026-11-01T00:00:00.000Z')).subscription
  const resolved = resolveWorkspaceEntitlements({ billing: { subscription: trial, planId: 'professional' } }, new Date('2026-11-16T00:00:00.000Z'))
  assert.equal(resolved.subscription.status, 'expired')
  assert.equal(resolved.plan.id, 'free')
  assert.equal(resolved.entitlements.limits.activeJobs, 3)
  assert.equal(resolved.subscription.trialUsed, true)
})


test('seat and active-job limits fail closed for missing or malformed entitlements', () => {
  const currentRequirements = [{ id: 'one', status: 'Open' }]
  const nextRequirements = [...currentRequirements, { id: 'two', status: 'Open' }]
  for (const invalidLimit of [undefined, 'not-a-limit', -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const entitlements = { limits: { seats: invalidLimit, activeJobs: invalidLimit } }
    assert.equal(evaluateSeatLimit(entitlements, 1, 2).allowed, false)
    assert.equal(evaluateSeatLimit(entitlements, 1, 2).valid, false)
    assert.equal(evaluateActiveJobLimit(entitlements, currentRequirements, nextRequirements).allowed, false)
    assert.equal(evaluateActiveJobLimit(entitlements, currentRequirements, nextRequirements).valid, false)
    const status = getLimitStatus(entitlements, { seats: 1, activeJobs: 1 })
    assert.equal(status.seats.unlimited, false)
    assert.equal(status.seats.canAdd, false)
    assert.equal(status.activeJobs.unlimited, false)
    assert.equal(status.activeJobs.canAdd, false)
  }
})

test('only explicit null seat and active-job limits mean unlimited', () => {
  const entitlements = { limits: { seats: null, activeJobs: null } }
  assert.equal(evaluateSeatLimit(entitlements, 100, 101).allowed, true)
  assert.equal(evaluateActiveJobLimit(entitlements, [{ status: 'Open' }], [{ status: 'Open' }, { status: 'Open' }]).allowed, true)
  const status = getLimitStatus(entitlements, { seats: 100, activeJobs: 100 })
  assert.equal(status.seats.unlimited, true)
  assert.equal(status.activeJobs.unlimited, true)
  assert.equal(status.seats.canAdd, true)
})

test('seat and active-job checks preserve reductions while already above a valid cap', () => {
  const entitlements = { limits: { seats: 1, activeJobs: 1 } }
  assert.equal(evaluateSeatLimit(entitlements, 2, 1).allowed, true)
  assert.equal(evaluateActiveJobLimit(entitlements, [{ status: 'Open' }, { status: 'Open' }], [{ status: 'Open' }]).allowed, true)
})

test('limit status rejects fractional and malformed usage values', () => {
  const status = getLimitStatus({ limits: { seats: 2, activeJobs: 2 } }, { seats: 0.5, activeJobs: 'unknown' })
  assert.equal(status.seats.withinLimit, false)
  assert.equal(status.seats.canAdd, false)
  assert.equal(status.activeJobs.withinLimit, false)
  assert.equal(status.activeJobs.canAdd, false)
})
