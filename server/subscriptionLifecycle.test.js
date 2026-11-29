import test from 'node:test'
import assert from 'node:assert/strict'
import { expireTrial, normalizeSubscription, startTrial, subscriptionSummary, switchToFree } from './subscriptionLifecycle.js'

test('trial starts for a draft paid plan with 14 days and no payment details', () => {
  const now = new Date('2026-11-20T10:00:00.000Z')
  const result = startTrial({}, 'growth', now)
  assert.equal(result.ok, true)
  assert.equal(result.subscription.status, 'trialing')
  assert.equal(result.subscription.planId, 'growth')
  assert.equal(result.subscription.trialUsed, true)
  assert.equal(result.subscription.trialEndsAt, '2026-12-04T10:00:00.000Z')
  assert.equal('paymentMethod' in result.subscription, false)
})

test('trial can only be started once per workspace', () => {
  const result = startTrial({ trialUsed: true, trialStartedAt: '2026-01-01T00:00:00.000Z', status: 'expired' }, 'starter')
  assert.equal(result.ok, false)
  assert.equal(result.code, 'TRIAL_ALREADY_USED')
})

test('rejects Free and Enterprise as trial targets', () => {
  assert.equal(startTrial({}, 'free').code, 'INVALID_TRIAL_PLAN')
  assert.equal(startTrial({}, 'enterprise').code, 'INVALID_TRIAL_PLAN')
})

test('trial expiration downgrades to Free and preserves trial history', () => {
  const trial = startTrial({}, 'starter', new Date('2026-01-01T00:00:00.000Z')).subscription
  const result = expireTrial(trial, new Date('2026-01-15T00:00:00.000Z'))
  assert.equal(result.changed, true)
  assert.equal(result.subscription.status, 'expired')
  assert.equal(result.subscription.planId, 'free')
  assert.equal(result.subscription.trialUsed, true)
  assert.equal(result.subscription.trialStartedAt, trial.trialStartedAt)
})

test('trial expiry is idempotent and does not expire early', () => {
  const trial = startTrial({}, 'growth', new Date('2026-01-01T00:00:00.000Z')).subscription
  assert.equal(expireTrial(trial, new Date('2026-01-14T23:59:59.999Z')).changed, false)
  const expired = expireTrial(trial, new Date('2026-01-15T00:00:00.000Z')).subscription
  assert.equal(expireTrial(expired, new Date('2026-01-16T00:00:00.000Z')).changed, false)
})

test('subscription summary provides trial countdown', () => {
  const trial = startTrial({}, 'professional', new Date('2026-01-01T00:00:00.000Z')).subscription
  assert.equal(subscriptionSummary(trial, new Date('2026-01-10T00:00:00.000Z')).daysRemaining, 5)
})

test('switching to Free preserves trial-used history and is immediate', () => {
  const trial = startTrial({}, 'starter', new Date('2026-01-01T00:00:00.000Z')).subscription
  const free = switchToFree(trial, new Date('2026-01-03T00:00:00.000Z'))
  assert.equal(free.status, 'free')
  assert.equal(free.planId, 'free')
  assert.equal(free.trialUsed, true)
  assert.equal(free.cancelledAt, '2026-01-03T00:00:00.000Z')
})

test('normalization fails safely for unknown subscription values', () => {
  const result = normalizeSubscription({ status: 'mystery', planId: 'bogus' })
  assert.equal(result.status, 'free')
  assert.equal(result.planId, 'free')
})


test('normalization preserves absent and null subscription timestamps as null', () => {
  const result = normalizeSubscription({
    status: 'free',
    planId: 'free',
    trialStartedAt: null,
    trialEndsAt: null,
    startedAt: null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelledAt: null,
    updatedAt: null,
  })
  assert.equal(result.trialStartedAt, null)
  assert.equal(result.trialEndsAt, null)
  assert.equal(result.startedAt, null)
  assert.equal(result.currentPeriodStart, null)
  assert.equal(result.currentPeriodEnd, null)
  assert.equal(result.cancelledAt, null)
  assert.equal(result.updatedAt, null)
})
