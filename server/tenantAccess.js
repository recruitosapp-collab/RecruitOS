import { isValidTenantId } from './tenantContext.js'

const allowedMembershipRoles = new Set(['owner', 'admin', 'recruiter', 'viewer', 'vendor'])

/**
 * Resolve a requested tenant only when the authenticated app user has an active
 * membership and the tenant itself is active. No header/query value is trusted
 * without this database check.
 */
export async function resolveTenantMembership({ supabase, actor, requestedTenantId }) {
  if (!actor?.id) return { ok: false, status: 401, error: 'Sign in required.' }
  if (!isValidTenantId(requestedTenantId)) return { ok: false, status: 400, error: 'A valid tenant ID is required.' }
  if (!supabase) return { ok: false, status: 503, error: 'Tenant membership service is unavailable.' }

  const tenantResult = await supabase
    .from('platform_tenants')
    .select('id,status,plan_code')
    .eq('id', requestedTenantId)
    .maybeSingle()
  if (tenantResult.error) return { ok: false, status: 503, error: 'Could not verify tenant status.' }
  if (!tenantResult.data) return { ok: false, status: 404, error: 'Tenant not found.' }
  if (tenantResult.data.status !== 'active') return { ok: false, status: 403, error: 'Tenant is not active.' }

  const membershipResult = await supabase
    .from('platform_tenant_memberships')
    .select('tenant_id,app_user_id,role_code,status')
    .eq('tenant_id', requestedTenantId)
    .eq('app_user_id', actor.id)
    .maybeSingle()
  if (membershipResult.error) return { ok: false, status: 503, error: 'Could not verify tenant membership.' }
  const membership = membershipResult.data
  if (!membership || membership.status !== 'active' || !allowedMembershipRoles.has(membership.role_code)) {
    return { ok: false, status: 403, error: 'Active tenant membership is required.' }
  }
  if (membership.role_code === 'vendor') {
    const vendorMemberResult = await supabase.from('platform_tenant_vendor_members')
      .select('id,status').eq('tenant_id', requestedTenantId).eq('app_user_id', actor.id).eq('status', 'active').limit(1)
    if (vendorMemberResult.error) return { ok: false, status: 503, error: 'Could not verify vendor membership.' }
    if (!vendorMemberResult.data?.length) return { ok: false, status: 403, error: 'Active vendor relationship is required.' }
  }

  const planResult = await supabase.from('platform_plans')
    .select('code,name,active,seat_limit,storage_limit_bytes,active_job_limit,candidate_limit,monthly_ai_credits,monthly_price_inr,annual_price_inr,features')
    .eq('code', tenantResult.data.plan_code).maybeSingle()
  if (planResult.error) return { ok: false, status: 503, error: 'Could not verify tenant plan entitlements.' }
  const plan = planResult.data
  if (!plan || !plan.active) return { ok: false, status: 403, error: 'Tenant plan is unavailable.' }

  const subscriptionResult = await supabase.from('platform_subscriptions')
    .select('status,ends_at,starts_at')
    .eq('tenant_id', requestedTenantId).order('created_at', { ascending: false }).limit(1)
  if (subscriptionResult.error) return { ok: false, status: 503, error: 'Could not verify tenant subscription.' }
  const subscription = subscriptionResult.data?.[0] || null
  const subscriptionExpired = Boolean(subscription?.ends_at && new Date(subscription.ends_at).getTime() <= Date.now())
  const subscriptionNotStarted = Boolean(subscription?.starts_at && new Date(subscription.starts_at).getTime() > Date.now())
  const subscriptionMissing = !subscription && plan.code !== 'free'
  const subscriptionAllowsAI = (plan.code === 'free' && !subscription) || Boolean(subscription && ['trial','active','past_due'].includes(subscription.status) && !subscriptionExpired && !subscriptionNotStarted)
  const subscriptionAllowsWorkspace = plan.code === 'free' || Boolean(subscription && (['trial','active','past_due'].includes(subscription.status) && !subscriptionExpired && !subscriptionNotStarted || subscription.status === 'cancelled' && Boolean(subscription.ends_at) && !subscriptionExpired && !subscriptionNotStarted))
  const entitlements = {
    planCode: plan.code,
    seatLimit: plan.seat_limit,
    storageLimitBytes: plan.storage_limit_bytes,
    activeJobLimit: plan.active_job_limit,
    candidateLimit: plan.candidate_limit,
    monthlyAiCredits: plan.monthly_ai_credits,
    monthlyPriceInr: plan.monthly_price_inr,
    annualPriceInr: plan.annual_price_inr,
    features: plan.features || {},
    subscriptionStatus: subscription?.status || 'uninitialized',
    subscriptionExpired,
    subscriptionNotStarted,
    subscriptionMissing,
    workspaceAccessEnabled: subscriptionAllowsWorkspace,
    aiSuiteEnabled: Boolean(plan.features?.ai_suite) && subscriptionAllowsAI,
  }
  return { ok: true, tenantId: tenantResult.data.id, membership, entitlements }
}
