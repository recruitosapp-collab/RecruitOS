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


export function evaluateSeatLimit(entitlements, currentActiveSeats, nextActiveSeats) {
  const limit = entitlements?.limits?.seats ?? null
  const current = Number(currentActiveSeats)
  const next = Number(nextActiveSeats)
  const valid = Number.isFinite(current) && current >= 0 && Number.isFinite(next) && next >= 0
  const exceeded = valid && limit !== null && Number.isFinite(Number(limit)) && next > Number(limit) && next > current
  return { allowed: valid && !exceeded, limit, current: valid ? current : null, next: valid ? next : null, added: valid ? Math.max(0, next - current) : null, exceeded }
}

export function evaluateActiveJobLimit(entitlements, currentRequirements = [], nextRequirements = []) {
  const limit = entitlements?.limits?.activeJobs ?? null
  const current = countActiveJobs(currentRequirements)
  const next = countActiveJobs(nextRequirements)
  const exceeded = limit !== null && Number.isFinite(Number(limit)) && next > Number(limit) && next > current
  return { allowed: !exceeded, limit, current, next, added: Math.max(0, next - current), exceeded }
}

export function getLimitStatus(entitlements, usage = {}) {
  return Object.fromEntries(Object.entries(entitlements?.limits ?? {}).map(([key, limit]) => {
    const rawCurrent = usage[key]
    const current = rawCurrent == null ? null : Number(rawCurrent)
    const unlimited = limit == null
    const validUsage = current !== null && Number.isFinite(current) && current >= 0
    return [key, {
      limit,
      current,
      remaining: !validUsage || unlimited ? null : Math.max(0, Number(limit) - current),
      unlimited,
      withinLimit: !validUsage ? null : unlimited || current <= Number(limit),
      canAdd: validUsage && (unlimited || current < Number(limit)),
    }]
  }))
}
