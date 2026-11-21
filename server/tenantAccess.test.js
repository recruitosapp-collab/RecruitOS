import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTenantMembership } from './tenantAccess.js'

const tenantId = '11111111-1111-4111-8111-111111111111'
const actor = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }

function mockSupabase({ tenant = { id: tenantId, status: 'active' }, membership = { tenant_id: tenantId, app_user_id: actor.id, role_code: 'recruiter', status: 'active' }, tenantError = null, membershipError = null } = {}) {
  return {
    from(table) {
      const state = { table, filters: {} }
      const query = {
        select() { return query },
        eq(key, value) { state.filters[key] = value; return query },
        maybeSingle() {
          if (table === 'platform_tenants') return Promise.resolve({ data: tenant, error: tenantError })
          return Promise.resolve({ data: membership, error: membershipError })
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
