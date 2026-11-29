import { getDraftPlan } from './billingPlans.js'

export const DEFAULT_TRIAL_DAYS = 14
export const SUBSCRIPTION_STATUSES = Object.freeze(['free', 'trialing', 'active', 'past_due', 'grace_period', 'cancelled', 'expired'])

const iso = (value) => {
  if (value === null || value === undefined || value === '') return null
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toISOString() : null
}

export function normalizeSubscription(subscription = {}, fallbackPlanId = 'free') {
  const status = SUBSCRIPTION_STATUSES.includes(subscription.status) ? subscription.status : 'free'
  const planId = getDraftPlan(subscription.planId || fallbackPlanId)?.id || 'free'
  return {
    status,
    planId: status === 'free' || status === 'expired' || status === 'cancelled' ? 'free' : planId,
    billingInterval: ['monthly', 'annual'].includes(subscription.billingInterval) ? subscription.billingInterval : null,
    trialStartedAt: iso(subscription.trialStartedAt),
    trialEndsAt: iso(subscription.trialEndsAt),
    trialUsed: Boolean(subscription.trialUsed || subscription.trialStartedAt),
    startedAt: iso(subscription.startedAt),
    currentPeriodStart: iso(subscription.currentPeriodStart),
    currentPeriodEnd: iso(subscription.currentPeriodEnd),
    cancelledAt: iso(subscription.cancelledAt),
    updatedAt: iso(subscription.updatedAt),
  }
}

export function startTrial(subscription = {}, planId, now = new Date(), trialDays = DEFAULT_TRIAL_DAYS) {
  const plan = getDraftPlan(planId)
  if (!plan || plan.id === 'free' || plan.id === 'enterprise') return { ok: false, code: 'INVALID_TRIAL_PLAN', error: 'Choose Starter, Growth, or Professional for the trial.' }
  const current = normalizeSubscription(subscription)
  if (current.trialUsed) return { ok: false, code: 'TRIAL_ALREADY_USED', error: 'This workspace has already used its free trial.' }
  if (!['free', 'expired'].includes(current.status)) return { ok: false, code: 'SUBSCRIPTION_EXISTS', error: 'A trial or subscription is already active.' }
  const started = new Date(now)
  if (!Number.isFinite(started.getTime())) return { ok: false, code: 'INVALID_DATE', error: 'Trial start date is invalid.' }
  const ends = new Date(started.getTime() + Math.max(1, Math.min(30, Number(trialDays) || DEFAULT_TRIAL_DAYS)) * 86400000)
  return {
    ok: true,
    subscription: {
      status: 'trialing',
      planId: plan.id,
      billingInterval: null,
      trialStartedAt: started.toISOString(),
      trialEndsAt: ends.toISOString(),
      trialUsed: true,
      startedAt: started.toISOString(),
      currentPeriodStart: started.toISOString(),
      currentPeriodEnd: ends.toISOString(),
      cancelledAt: null,
      updatedAt: started.toISOString(),
    },
  }
}

export function expireTrial(subscription = {}, now = new Date()) {
  const current = normalizeSubscription(subscription)
  if (current.status !== 'trialing' || !current.trialEndsAt || new Date(current.trialEndsAt).getTime() > new Date(now).getTime()) {
    return { changed: false, subscription: current }
  }
  const timestamp = new Date(now).toISOString()
  return {
    changed: true,
    subscription: {
      ...current,
      status: 'expired',
      planId: 'free',
      currentPeriodEnd: current.trialEndsAt,
      updatedAt: timestamp,
    },
  }
}

export function switchToFree(subscription = {}, now = new Date()) {
  const current = normalizeSubscription(subscription)
  const timestamp = new Date(now).toISOString()
  return {
    ...current,
    status: 'free',
    planId: 'free',
    billingInterval: null,
    currentPeriodStart: timestamp,
    currentPeriodEnd: null,
    cancelledAt: current.status === 'trialing' ? timestamp : current.cancelledAt,
    updatedAt: timestamp,
  }
}

export function subscriptionSummary(subscription = {}, now = new Date()) {
  const current = normalizeSubscription(subscription)
  const expired = expireTrial(current, now)
  const resolved = expired.subscription
  const daysRemaining = resolved.status === 'trialing' && resolved.trialEndsAt
    ? Math.max(0, Math.ceil((new Date(resolved.trialEndsAt).getTime() - new Date(now).getTime()) / 86400000))
    : 0
  return { ...resolved, daysRemaining, trialExpired: expired.changed }
}
