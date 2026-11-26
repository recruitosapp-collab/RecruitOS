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
  if (typeof module !== 'string' || !Object.prototype.hasOwnProperty.call(moduleFeatureMap, module)) return false
  const featureKey = moduleFeatureMap[module]
  return featureKey === null || hasFeature(entitlements, featureKey)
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

function countValue(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value.trim())) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null
}

function limitConfiguration(entitlements, key) {
  const limits = entitlements?.limits
  if (!limits || typeof limits !== 'object' || Array.isArray(limits)
    || !Object.prototype.hasOwnProperty.call(limits, key)) {
    return { configured: false, unlimited: false, value: null }
  }
  const raw = limits[key]
  if (raw === null) return { configured: true, unlimited: true, value: null }
  const value = countValue(raw)
  return { configured: value !== null, unlimited: false, value }
}

export function countActiveJobs(requirements = []) {
  return (Array.isArray(requirements) ? requirements : []).filter((item) => !activeJobStatuses.has(item?.status)).length
}

export function evaluateSeatLimit(entitlements, currentActiveSeats, nextActiveSeats) {
  const current = countValue(currentActiveSeats)
  const next = countValue(nextActiveSeats)
  const validUsage = current !== null && next !== null
  const configuration = limitConfiguration(entitlements, 'seats')
  const increase = validUsage && next > current
  const exceeded = validUsage && configuration.configured && !configuration.unlimited
    && increase && next > configuration.value
  const allowed = validUsage && (configuration.configured ? !exceeded : !increase)
  return {
    allowed,
    limit: configuration.configured ? configuration.value : undefined,
    current,
    next,
    added: validUsage ? Math.max(0, next - current) : null,
    exceeded,
    configurationValid: configuration.configured,
    reason: !validUsage ? 'INVALID_USAGE' : !configuration.configured && increase
      ? 'LIMIT_CONFIGURATION_INVALID' : exceeded ? 'LIMIT_EXCEEDED' : null,
  }
}

export function evaluateActiveJobLimit(entitlements, currentRequirements = [], nextRequirements = []) {
  const current = countActiveJobs(currentRequirements)
  const next = countActiveJobs(nextRequirements)
  const configuration = limitConfiguration(entitlements, 'activeJobs')
  const increase = next > current
  const exceeded = configuration.configured && !configuration.unlimited
    && increase && next > configuration.value
  const allowed = configuration.configured ? !exceeded : !increase
  return {
    allowed,
    limit: configuration.configured ? configuration.value : undefined,
    current,
    next,
    added: Math.max(0, next - current),
    exceeded,
    configurationValid: configuration.configured,
    reason: !configuration.configured && increase
      ? 'LIMIT_CONFIGURATION_INVALID' : exceeded ? 'LIMIT_EXCEEDED' : null,
  }
}

export function getLimitStatus(entitlements, usage = {}) {
  const limits = entitlements?.limits
  if (!limits || typeof limits !== 'object' || Array.isArray(limits)) return {}
  return Object.entries(limits).map(([key, rawLimit]) => {
    const current = countValue(usage?.[key])
    const configuration = limitConfiguration(entitlements, key)
    const withinLimit = current === null || !configuration.configured
      ? null
      : configuration.unlimited || current <= configuration.value
    return [key, {
      limit: configuration.configured ? configuration.value : rawLimit,
      current,
      remaining: current === null || !configuration.configured || configuration.unlimited
        ? null : Math.max(0, configuration.value - current),
      unlimited: configuration.configured && configuration.unlimited,
      withinLimit,
      canAdd: current !== null && configuration.configured
        && (configuration.unlimited || current < configuration.value),
      configurationValid: configuration.configured,
    }]
  }).reduce((status, [key, value]) => {
    status[key] = value
    return status
  }, {})
}
