import { isValidTenantId } from './tenantContext.js'

const allowedMembershipRoles = new Set(['owner', 'admin', 'recruiter', 'viewer'])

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
    .select('id,status')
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
  return { ok: true, tenantId: tenantResult.data.id, membership }
}
