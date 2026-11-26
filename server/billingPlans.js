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
    // `null` is an intentional unlimited-credit override; only `undefined` means inherit the plan value.
    includedAiCredits: normalized.includedAiCredits === undefined
      ? planDefinition.includedAiCredits
      : normalized.includedAiCredits,
  }
}

export function hasFeature(entitlements, featureKey, minimum = 'basic') {
  const value = entitlements?.features?.[featureKey]
  if (value === true) return true
  if (value === false || value == null) return false
  if (typeof value !== 'string') return false
  const levels = ['basic', 'limited', 'standard', 'full', 'configurable', 'advanced']
  return levels.indexOf(value) >= levels.indexOf(minimum)
}

export function isWithinLimit(entitlements, limitKey, currentUsage) {
  const limit = entitlements?.limits?.[limitKey]
  // Only an explicit null limit means unlimited. Missing or malformed values
  // must fail closed rather than accidentally granting an operation.
  if (limit === null) return true
  const validInteger = (value) => {
    if (typeof value === 'number') return Number.isSafeInteger(value) && value >= 0 ? value : null
    if (typeof value !== 'string' || !/^(0|[1-9][0-9]*)$/.test(value.trim())) return null
    const parsed = Number(value)
    return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null
  }
  const normalizedLimit = validInteger(limit)
  const normalizedUsage = validInteger(currentUsage)
  if (normalizedLimit === null || normalizedUsage === null) return false
  return normalizedUsage < normalizedLimit
}
