import { DRAFT_PLAN_CATALOGUE, getDraftPlan, resolveEntitlements } from './billingPlans.js'

const DEFAULT_PLAN_ID = 'free'

export function resolveWorkspaceEntitlements(settings = {}) {
  const planId = settings.billing?.planId || settings.billingPlanId || DEFAULT_PLAN_ID
  const plan = getDraftPlan(planId) || getDraftPlan(DEFAULT_PLAN_ID)
  const overrides = settings.billing?.entitlementOverrides || settings.entitlementOverrides || {}
  return {
    plan,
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
