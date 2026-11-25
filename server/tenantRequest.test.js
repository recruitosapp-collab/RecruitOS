import test from 'node:test'
import assert from 'node:assert/strict'
import { createTenantRequestHandler, isTenantScopedPath } from './tenantRequest.js'
import { currentTenantId } from './tenantContext.js'
import { currentTenantAuthState } from './tenantAuthState.js'

const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'
const actorA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
const actorB = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }

function mockDb(memberships) {
  return {
    from(table) {
      let filters = {}
      const q = {
        select() { return q },
        eq(key, value) { filters[key] = value; return q },
        order() { return q },
        limit() { return Promise.resolve({ data: table === 'platform_subscriptions' ? [{ status: 'trial', starts_at: null, ends_at: null }] : [], error: null }) },
        maybeSingle() {
          if (table === 'platform_tenants') return Promise.resolve({ data: { id: filters.id, status: 'active', plan_code: 'starter' }, error: null })
          if (table === 'platform_tenant_memberships') return Promise.resolve({ data: memberships[filters.app_user_id]?.[filters.tenant_id] || null, error: null })
          if (table === 'platform_plans') return Promise.resolve({ data: { code: 'starter', name: 'Starter', active: true, seat_limit: 5, storage_limit_bytes: 1000000, active_job_limit: 10, candidate_limit: 100, monthly_ai_credits: 100, monthly_price_inr: 0, annual_price_inr: 0, features: { ai_suite: true } }, error: null })
          if (table === 'platform_subscriptions') return q
          throw new Error('Unexpected table: ' + table)
        },
      }
      return q
    },
  }
}
function responseMock() {
  return {
    headers: {}, body: '', statusCode: 200,
    setHeader(name, value) { this.headers[name] = value },
    on() {},
    writeHead(status, headers) { this.statusCode = status; this.headers = { ...this.headers, ...headers } },
    end(body='') { this.body = body },
  }
}
function request(path, tenantId, actor) {
  return { url: path, headers: { host: 'test', 'x-recruitos-tenant-id': tenantId }, actor }
}

test('identifies only tenant data API paths', () => {
  assert.equal(isTenantScopedPath('/api/workspace'), true)
  assert.equal(isTenantScopedPath('/api/documents/abc'), true)
  assert.equal(isTenantScopedPath('/api/vendors/vendor-123/invitations'), true)
  assert.equal(isTenantScopedPath('/api/vendor/invitations/invite-123'), true)
  assert.equal(isTenantScopedPath('/api/auth/login'), false)
  assert.equal(isTenantScopedPath('/api/platform/tenants'), false)
})

test('tenant request context and auth state are isolated concurrently', async () => {
  const memberships = {
    [actorA.id]: { [tenantA]: { tenant_id: tenantA, app_user_id: actorA.id, role_code: 'owner', status: 'active' } },
    [actorB.id]: { [tenantB]: { tenant_id: tenantB, app_user_id: actorB.id, role_code: 'recruiter', status: 'active' } },
  }
  const contexts = []
  const wrapped = createTenantRequestHandler({
    supabase: mockDb(memberships),
    authenticate: req => {
      const state = currentTenantAuthState()
      return state.users.find(user => user.id === req.actor?.id) || null
    },
    loadTenantAuthState: async tenantId => ({
      users: [{ ... (tenantId === tenantA ? actorA : actorB), tenantId }],
      roles: [{ tenantId }],
      sessions: new Map(),
      loginAttempts: new Map(),
    }),
    handler: async req => { await new Promise(resolve => setTimeout(resolve, req.actor.id === actorA.id ? 15 : 1)); contexts.push({ tenantId: currentTenantId(), state: currentTenantAuthState() }); return req.actor?.id },
  })
  const results = await Promise.all([
    wrapped(request('/api/workspace', tenantA, actorA), responseMock()),
    wrapped(request('/api/workspace', tenantB, actorB), responseMock()),
  ])
  assert.deepEqual(results, [actorA.id, actorB.id])
  assert.deepEqual(contexts.map(item => item.tenantId).sort(), [tenantA, tenantB].sort())
  assert.notEqual(contexts[0].state, contexts[1].state)
  assert.deepEqual(contexts.flatMap(item => item.state.users.map(u => u.tenantId)).sort(), [tenantA, tenantB].sort())
  assert.deepEqual(contexts.flatMap(item => item.state.roles.map(r => r.tenantId)).sort(), [tenantA, tenantB].sort())
  assert.equal(currentTenantId(), null)
})

test('authentication resolves only from selected tenant state before membership validation', async () => {
  const memberships = {
    [actorA.id]: { [tenantA]: { tenant_id: tenantA, app_user_id: actorA.id, role_code: 'owner', status: 'active' } },
  }
  let authStateLoaded = false
  const wrapped = createTenantRequestHandler({
    supabase: mockDb(memberships),
    loadTenantAuthState: async tenantId => { authStateLoaded = true; return { users: [actorA], sessions: new Map(), roles: [], loginAttempts: new Map() } },
    authenticate: req => {
      assert.equal(authStateLoaded, true)
      return currentTenantAuthState().users.find(user => user.id === req.actor?.id) || null
    },
    handler: () => 'ok',
  })
  const response = responseMock()
  await wrapped(request('/api/workspace', tenantA, actorA), response)
  assert.equal(response.statusCode, 200)
})

test('blocks cross-tenant membership spoofing', async () => {
  const memberships = {
    [actorA.id]: { [tenantA]: { tenant_id: tenantA, app_user_id: actorA.id, role_code: 'owner', status: 'active' } },
  }
  const wrapped = createTenantRequestHandler({
    supabase: mockDb(memberships),
    authenticate: req => req.actor,
    handler: () => { throw new Error('Handler should not run for unauthorized tenant') },
  })
  const res = responseMock()
  await wrapped(request('/api/workspace', tenantB, actorA), res)
  assert.equal(res.statusCode, 403)
  assert.match(res.body, /Active tenant membership/)
})

test('tenant context is required by default for scoped endpoints', async () => {
  const wrapped = createTenantRequestHandler({ supabase: mockDb({}), authenticate: () => actorA, handler: () => assert.fail('handler should not run') })
  const res = responseMock()
  await wrapped({ url: '/api/workspace', headers: { host: 'test' } }, res)
  assert.equal(res.statusCode, 400)
  assert.match(res.body, /Tenant context is required/)
})

test('required mode rejects missing tenant context on scoped endpoints', async () => {
  const wrapped = createTenantRequestHandler({ supabase: mockDb({}), authenticate: () => actorA, required: true, handler: () => assert.fail('handler should not run') })
  const res = responseMock()
  await wrapped({ url: '/api/workspace', headers: { host: 'test' } }, res)
  assert.equal(res.statusCode, 400)
  assert.match(res.body, /Tenant context is required/)
})

test('cloud Platform Admin auth and API routes load inside the explicit Platform Admin tenant context', async () => {
  const platformTenantId = '33333333-3333-4333-8333-333333333333'
  const wrapped = createTenantRequestHandler({
    supabase: mockDb({}),
    platformTenantId,
    authenticate: () => null,
    loadTenantAuthState: async () => ({ users: [{ id: 'platform-user' }], roles: [], sessions: new Map(), loginAttempts: new Map() }),
    required: true,
    handler: async () => ({ tenantId: currentTenantId(), userId: currentTenantAuthState().users[0].id }),
  })
  for (const path of ['/api/auth/login', '/api/platform/tenants']) {
    const result = await wrapped({ url: path, headers: { host: 'test' } }, responseMock())
    assert.deepEqual(result, { tenantId: platformTenantId, userId: 'platform-user' })
  }
})

test('cloud Platform Admin routes fail closed when the configured Platform Admin tenant is missing', async () => {
  const wrapped = createTenantRequestHandler({
    supabase: mockDb({}),
    platformTenantId: null,
    authenticate: () => null,
    required: true,
    handler: () => assert.fail('Platform Admin handler must not run without a tenant context'),
  })
  const response = responseMock()
  await wrapped({ url: '/api/platform/tenants', headers: { host: 'test' } }, response)
  assert.equal(response.statusCode, 503)
  assert.match(response.body, /explicit valid tenant ID/)
})

test('Platform Admin routes reject workspace tenant selectors', async () => {
  const wrapped = createTenantRequestHandler({
    supabase: mockDb({}),
    platformTenantId: '33333333-3333-4333-8333-333333333333',
    authenticate: () => null,
    handler: () => assert.fail('Platform Admin route must not accept a workspace tenant selector'),
  })
  const response = responseMock()
  await wrapped({ url: '/api/platform/tenants', headers: { host: 'test', 'x-recruitos-tenant-id': tenantA } }, response)
  assert.equal(response.statusCode, 400)
  assert.match(response.body, /cannot use a workspace tenant selector/)
})
