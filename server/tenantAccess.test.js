import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTenantMembership } from './tenantAccess.js'

const tenantId = '11111111-1111-4111-8111-111111111111'
const actor = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }

function mockSupabase({ tenant = { id: tenantId, status: 'active', plan_code: 'starter' }, membership = { tenant_id: tenantId, app_user_id: actor.id, role_code: 'recruiter', status: 'active' }, vendorMembers = [], tenantError = null, membershipError = null, vendorMemberError = null } = {}) {
  return {
    from(table) {
      const state = { table, filters: {} }
      const query = {
        select() { return query },
        eq(key, value) { state.filters[key] = value; return query },
        order() { return query },
        limit() { return Promise.resolve(table === 'platform_tenant_vendor_members' ? { data: vendorMembers, error: vendorMemberError } : { data: [{ status: 'trial', ends_at: null, starts_at: null }], error: null }) },
        maybeSingle() {
          if (table === 'platform_tenants') return Promise.resolve({ data: tenant, error: tenantError })
          if (table === 'platform_tenant_memberships') return Promise.resolve({ data: membership, error: membershipError })\n          if (table === 'platform_tenant_vendor_members') return query
          if (table === 'platform_plans') return Promise.resolve({ data: { code: 'starter', name: 'Starter', active: true, seat_limit: 5, storage_limit_bytes: 1000000, active_job_limit: 10, candidate_limit: 100, monthly_ai_credits: 100, monthly_price_inr: 0, annual_price_inr: 0, features: { ai_suite: true } }, error: null })
          if (table === 'platform_subscriptions') return query
          throw new Error('Unexpected table: ' + table)
        },
      }
      return query
    },
  }
}

test('resolves active membership', async () => {
  const result = await resolveTenantMembership({ supabase: mockSupabase(), actor, requestedTenantId: tenantId })
  assert.equal(result.ok, true)
  assert.equal(result.tenantId, tenantId)
  assert.equal(result.membership.role_code, 'recruiter')
})

test('rejects missing actor and malformed tenant IDs', async () => {
  assert.equal((await resolveTenantMembership({ supabase: mockSupabase(), actor: null, requestedTenantId: tenantId })).status, 401)
  assert.equal((await resolveTenantMembership({ supabase: mockSupabase(), actor, requestedTenantId: 'invalid' })).status, 400)
})

test('rejects inactive tenant and inactive membership', async () => {
  assert.equal((await resolveTenantMembership({ supabase: mockSupabase({ tenant: { id: tenantId, status: 'suspended' } }), actor, requestedTenantId: tenantId })).status, 403)
  assert.equal((await resolveTenantMembership({ supabase: mockSupabase({ membership: { ...mockSupabase().membership, status: 'disabled' } }), actor, requestedTenantId: tenantId })).status, 403)
})

test('rejects absent membership and fails closed on query errors', async () => {
  assert.equal((await resolveTenantMembership({ supabase: mockSupabase({ membership: null }), actor, requestedTenantId: tenantId })).status, 403)
  assert.equal((await resolveTenantMembership({ supabase: mockSupabase({ tenantError: new Error('db') }), actor, requestedTenantId: tenantId })).status, 503)
})


test('vendor memberships require an active vendor relationship record', async () => {
  const vendorMembership = { tenant_id: tenantId, app_user_id: actor.id, role_code: 'vendor', status: 'active' }
  const valid = await resolveTenantMembership({ supabase: mockSupabase({ membership: vendorMembership, vendorMembers: [{ id: 'vendor-member-1', status: 'active' }] }), actor, requestedTenantId: tenantId })
  assert.equal(valid.ok, true)
  const missing = await resolveTenantMembership({ supabase: mockSupabase({ membership: vendorMembership, vendorMembers: [] }), actor, requestedTenantId: tenantId })
  assert.equal(missing.status, 403)
  const failed = await resolveTenantMembership({ supabase: mockSupabase({ membership: vendorMembership, vendorMemberError: new Error('db') }), actor, requestedTenantId: tenantId })
  assert.equal(failed.status, 503)
})
