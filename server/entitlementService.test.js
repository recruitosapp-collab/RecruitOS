import test from 'node:test'
import assert from 'node:assert/strict'
import { getFeatureAccess, getLimitStatus, getPublicDraftPlans, resolveWorkspaceEntitlements } from './entitlementService.js'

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
