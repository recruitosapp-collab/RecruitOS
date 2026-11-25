import { DRAFT_PLAN_CATALOGUE, getDraftPlan, hasFeature, resolveEntitlements } from './billingPlans.js'
import { subscriptionSummary } from './subscriptionLifecycle.js'

const DEFAULT_PLAN_ID = 'free'

export function resolveWorkspaceEntitlements(settings = {}, now = new Date()) {
  const billing = settings.billing || {}
  const legacyPlanId = billing.planId || settings.billingPlanId || DEFAULT_PLAN_ID
  const hasSubscription = billing.subscription && typeof billing.subscription === 'object'
  const subscription = hasSubscription ? subscriptionSummary(billing.subscription, now) : null
  const planId = subscription
    ? subscription.planId
    : legacyPlanId
  const plan = getDraftPlan(planId) || getDraftPlan(DEFAULT_PLAN_ID)
  const baseOverrides = billing.entitlementOverrides || settings.entitlementOverrides || {}
  const platformOverrides = billing.platformEntitlementOverrides || {}
  const overrides = { ...baseOverrides, ...platformOverrides, features: { ...(baseOverrides.features || {}), ...(platformOverrides.features || {}) } }
  return {
    plan,
    subscription,
    entitlements: resolveEntitlements(plan, overrides),
    planCatalogueVersion: 1,
    isDraftCatalogue: true,
  }
}

export function getPublicDraftPlans() {
  return DRAFT_PLAN_CATALOGUE.filter((plan) => plan.public).map(({ id, name, currency, monthlyPriceInr, annualPriceInr, limits, includedAiCredits, features, trialDays, status }) => ({
    id, name, currency, monthlyPriceInr, annualPriceInr, limits: { ...limits },
    includedAiCredits, features: { ...features }, trialDays, status,
  }))
}

const moduleFeatureMap = {
  Dashboard: 'dashboard',
  'AI Assistant': null,
  Clients: 'crm',
  'Leads & CRM': 'crm',
  Agreements: 'agreements',
  Requirements: 'requirements',
  Candidates: 'ats',
  Interviews: 'interviews',
  Placements: 'placements',
  Invoices: 'invoices',
  Documents: null,
  Collections: 'collections',
  Recruiters: 'recruiterManagement',
  Vendors: 'vendorManagement',
  Reports: 'reports',
  Settings: null,
}

export function isModuleEnabled(entitlements, module) {
  const featureKey = moduleFeatureMap[module]
  return featureKey === null || featureKey === undefined || hasFeature(entitlements, featureKey)
}

export function getFeatureAccess(entitlements) {
  return Object.fromEntries(Object.entries(moduleFeatureMap).map(([module, featureKey]) => [
    module,
    featureKey === null ? { enabled: true, featureKey: null, level: 'included' } : {
      enabled: hasFeature(entitlements, featureKey),
      featureKey,
      level: entitlements?.features?.[featureKey] ?? false,
    },
  ]))
}


const activeJobStatuses = new Set(['Closed', 'Filled', 'Cancelled', 'On Hold'])

export function countActiveJobs(requirements = []) {
  return (Array.isArray(requirements) ? requirements : []).filter((item) => !activeJobStatuses.has(item?.status)).length
}


const safeNonNegativeInteger = (value) => {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null
  if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value.trim())) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null
}

export function evaluateSeatLimit(entitlements, currentActiveSeats, nextActiveSeats) {
  const rawLimit = entitlements?.limits?.seats
  const unlimited = rawLimit === null
  const limit = unlimited ? null : safeNonNegativeInteger(rawLimit)
  const current = safeNonNegativeInteger(currentActiveSeats)
  const next = safeNonNegativeInteger(nextActiveSeats)
  const valid = (unlimited || limit !== null) && current !== null && next !== null
  const exceeded = valid && !unlimited && next > limit && next > current
  return {
    allowed: valid && !exceeded,
    valid,
    unlimited: valid && unlimited,
    limit: valid ? limit : null,
    current,
    next,
    added: valid ? Math.max(0, next - current) : null,
    exceeded,
  }
}

export function evaluateActiveJobLimit(entitlements, currentRequirements = [], nextRequirements = []) {
  const rawLimit = entitlements?.limits?.activeJobs
  const unlimited = rawLimit === null
  const limit = unlimited ? null : safeNonNegativeInteger(rawLimit)
  const current = countActiveJobs(currentRequirements)
  const next = countActiveJobs(nextRequirements)
  const valid = unlimited || limit !== null
  const exceeded = valid && !unlimited && next > limit && next > current
  return {
    allowed: valid && !exceeded,
    valid,
    unlimited: valid && unlimited,
    limit: valid ? limit : null,
    current,
    next,
    added: Math.max(0, next - current),
    exceeded,
  }
}

export function getLimitStatus(entitlements, usage = {}) {
  return Object.fromEntries(Object.entries(entitlements?.limits ?? {}).map(([key, rawLimit]) => {
    const rawCurrent = usage[key]
    const current = rawCurrent == null ? null : safeNonNegativeInteger(rawCurrent)
    const unlimited = rawLimit === null
    const normalizedLimit = unlimited ? null : safeNonNegativeInteger(rawLimit)
    const validLimit = unlimited || normalizedLimit !== null
    const hasUsage = rawCurrent != null
    const validUsage = current !== null
    return [key, {
      limit: validLimit ? normalizedLimit : null,
      current,
      remaining: validUsage && validLimit && !unlimited ? Math.max(0, normalizedLimit - current) : null,
      unlimited: validLimit && unlimited,
      valid: validLimit && validUsage,
      withinLimit: !hasUsage ? null : validLimit && validUsage && (unlimited || current <= normalizedLimit),
      canAdd: validUsage && validLimit && (unlimited || current < normalizedLimit),
    }]
  }))
}
