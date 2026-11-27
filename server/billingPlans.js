// Draft, configurable RecruitOS plan catalogue and entitlement helpers.
// Commercial values are provisional; do not use this module for checkout or billing.
export const PLAN_CATALOGUE_VERSION = 1

const featureSets = {
  free: {
    dashboard: 'basic',
    crm: 'basic',
    agreements: 'basic',
    requirements: 'basic',
    ats: 'basic',
    interviews: 'basic',
    placements: 'basic',
    replacementTracking: false,
    invoices: 'basic',
    collections: 'basic',
    recruiterManagement: false,
    vendorManagement: false,
    hierarchy: 'basic',
    rolePermissions: false,
    reports: 'basic',
    exports: 'limited',
    bulkOperations: 'limited',
    automation: false,
  },
  starter: {
    dashboard: 'standard',
    crm: 'full',
    agreements: 'full',
    requirements: 'full',
    ats: 'full',
    interviews: 'full',
    placements: 'full',
    replacementTracking: 'basic',
    invoices: 'basic',
    collections: 'basic',
    recruiterManagement: 'basic',
    vendorManagement: false,
    hierarchy: 'basic',
    rolePermissions: 'limited',
    reports: 'basic',
    exports: 'limited',
    bulkOperations: 'limited',
    automation: false,
  },
  growth: {
    dashboard: 'advanced',
    crm: 'full',
    agreements: 'full',
    requirements: 'full',
    ats: 'full',
    interviews: 'full',
    placements: 'full',
    replacementTracking: 'full',
    invoices: 'full',
    collections: 'full',
    recruiterManagement: 'full',
    vendorManagement: 'full',
    hierarchy: 'full',
    rolePermissions: 'configurable',
    reports: 'advanced',
    exports: 'full',
    bulkOperations: 'full',
    automation: 'basic',
  },
  professional: {
    dashboard: 'advanced',
    crm: 'full',
    agreements: 'full',
    requirements: 'full',
    ats: 'full',
    interviews: 'full',
    placements: 'full',
    replacementTracking: 'full',
    invoices: 'advanced',
    collections: 'advanced',
    recruiterManagement: 'advanced',
    vendorManagement: 'advanced',
    hierarchy: 'full',
    rolePermissions: 'advanced',
    reports: 'advanced',
    exports: 'full',
    bulkOperations: 'advanced',
    automation: 'advanced',
  },
}

const plan = (id, name, monthlyPriceInr, annualPriceInr, limits, includedAiCredits, features) => ({
  id,
  name,
  currency: 'INR',
  monthlyPriceInr,
  annualPriceInr,
  limits: { ...limits },
  includedAiCredits,
  features: { ...features },
  trialDays: id === 'free' ? 0 : 14,
  status: 'draft',
  public: id !== 'enterprise',
})

export const DRAFT_PLAN_CATALOGUE = Object.freeze([
  plan('free', 'Free', 0, 0, { seats: 1, activeJobs: 3, storageBytes: 1 * 1024 ** 3 }, 50, featureSets.free),
  plan('starter', 'Starter', 799, 7990, { seats: 2, activeJobs: 10, storageBytes: 5 * 1024 ** 3 }, 200, featureSets.starter),
  plan('growth', 'Growth', 1499, 14990, { seats: 5, activeJobs: 30, storageBytes: 25 * 1024 ** 3 }, 600, featureSets.growth),
  plan('professional', 'Professional', 2999, 29990, { seats: 10, activeJobs: 100, storageBytes: 100 * 1024 ** 3 }, 1500, featureSets.professional),
  plan('enterprise', 'Enterprise', null, null, { seats: null, activeJobs: null, storageBytes: null }, null, featureSets.professional),
])

export function getDraftPlan(planId) {
  return DRAFT_PLAN_CATALOGUE.find((entry) => entry.id === planId) ?? null
}

export function normalizeEntitlementOverrides(overrides = {}) {
  return {
    limits: { ...(overrides.limits ?? {}) },
    features: { ...(overrides.features ?? {}) },
    includedAiCredits: overrides.includedAiCredits,
  }
}

export function resolveEntitlements(planDefinition, overrides = {}) {
  if (!planDefinition) throw new TypeError('A plan definition is required.')
  const normalized = normalizeEntitlementOverrides(overrides)
  return {
    planId: planDefinition.id,
    limits: { ...planDefinition.limits, ...normalized.limits },
    features: { ...planDefinition.features, ...normalized.features },
    includedAiCredits: normalized.includedAiCredits ?? planDefinition.includedAiCredits,
  }
}

const featureLevels = ['basic', 'limited', 'standard', 'full', 'configurable', 'advanced']

function nonNegativeCount(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value.trim())) return false
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0
}

export function hasFeature(entitlements, featureKey, minimum = 'basic') {
  const features = entitlements?.features
  if (!features || typeof featureKey !== 'string' || !Object.prototype.hasOwnProperty.call(features, featureKey)) return false
  const minimumIndex = featureLevels.indexOf(minimum)
  if (minimumIndex < 0) return false
  const value = features[featureKey]
  if (value === true) return true
  if (value === false || value == null || typeof value !== 'string') return false
  const valueIndex = featureLevels.indexOf(value)
  return valueIndex >= 0 && valueIndex >= minimumIndex
}

export function isWithinLimit(entitlements, limitKey, currentUsage) {
  const limits = entitlements?.limits
  if (!limits || typeof limits !== 'object' || Array.isArray(limits)
    || typeof limitKey !== 'string' || !Object.prototype.hasOwnProperty.call(limits, limitKey)) return false
  const limit = limits[limitKey]
  if (!nonNegativeCount(currentUsage)) return false
  if (limit === null) return true
  if (!nonNegativeCount(limit)) return false
  return Number(currentUsage) < Number(limit)
}
