import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createTenantRequestHandler } from './tenantRequest.js'
import { currentTenantAuthState } from './tenantAuthState.js'

const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'
const userA = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', email: 'a@example.test', active: true }
const userB = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', email: 'b@example.test', active: true }
const tokenA = 'tenant-a-session-token'
const tokenB = 'tenant-b-session-token'

function fakeSupabase({ tenants = {}, memberships = {}, subscriptions = {}, plans = {} } = {}) {
  return {
    from(table) {
      let filters = {}
      const q = {
        select() { return q },
        eq(key, value) { filters[key] = value; return q },
        order() { return q },
        limit() { return Promise.resolve({ data: subscriptions[filters.tenant_id] || [{ status: 'trial', ends_at: null, starts_at: null }], error: null }) },
        maybeSingle() {
          if (table === 'platform_tenants') return Promise.resolve({ data: tenants[filters.id] || null, error: null })
          if (table === 'platform_tenant_memberships') return Promise.resolve({ data: memberships[filters.tenant_id]?.[filters.app_user_id] || null, error: null })
          if (table === 'platform_plans') return Promise.resolve({ data: plans[filters.code] || { code: filters.code, name: 'Test plan', active: true, seat_limit: 5, storage_limit_bytes: 1000000, active_job_limit: 10, candidate_limit: 100, monthly_ai_credits: 0, monthly_price_inr: 0, annual_price_inr: 0, features: { ai_suite: false } }, error: null })
          if (table === 'platform_subscriptions') return q
          throw new Error('Unexpected table: ' + table)
        },
      }
      return q
    },
  }
}

function makeApp({ tenantStatuses, membershipStatuses, tenantPlans = {}, subscriptions = {}, plans = {} } = {}) {
  const sessionsByTenant = {
    [tenantA]: new Map([[tokenA, userA]]),
    [tenantB]: new Map([[tokenB, userB]]),
  }
  const memberships = {
    [tenantA]: { [userA.id]: { tenant_id: tenantA, app_user_id: userA.id, role_code: 'owner', status: membershipStatuses?.[tenantA] || 'active' } },
    [tenantB]: { [userB.id]: { tenant_id: tenantB, app_user_id: userB.id, role_code: 'recruiter', status: membershipStatuses?.[tenantB] || 'active' } },
  }
  const supabase = fakeSupabase({
    tenants: {
      [tenantA]: { id: tenantA, status: tenantStatuses?.[tenantA] || 'active', plan_code: tenantPlans?.[tenantA] || 'free' },
      [tenantB]: { id: tenantB, status: tenantStatuses?.[tenantB] || 'active', plan_code: tenantPlans?.[tenantB] || 'free' },
    },
    memberships,
    subscriptions,
    plans,
  })
  const handler = createTenantRequestHandler({
    supabase,
    required: true,
    loadTenantAuthState: async tenantId => ({
      users: tenantId === tenantA ? [userA] : tenantId === tenantB ? [userB] : [],
      roles: [],
      sessions: sessionsByTenant[tenantId] || new Map(),
      loginAttempts: new Map(),
    }),
    authenticate: request => {
      const token = request.headers.cookie?.match(/recruitos_session=([^;]+)/)?.[1]
      return currentTenantAuthState().sessions.get(token) || null
    },
    handler: async (request, response) => {
      const user = currentTenantAuthState().sessions.get(request.headers.cookie?.match(/recruitos_session=([^;]+)/)?.[1])
      response.writeHead(200, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ tenantId: request.headers['x-recruitos-tenant-id'], userId: user.id }))
    },
  })
  const server = createServer(handler)
  return { server }
}

async function withApp(options, run) {
  const { server } = makeApp(options)
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  try { await run(`http://127.0.0.1:${address.port}`) }
  finally { await new Promise(resolve => server.close(resolve)) }
}

async function call(base, tenantId, token) {
  return fetch(base + '/api/workspace', {
    headers: { 'x-recruitos-tenant-id': tenantId, cookie: `recruitos_session=${token}` },
  })
}

test('HTTP tenant session access succeeds only in the owning tenant', async () => {
  await withApp({}, async base => {
    const response = await call(base, tenantA, tokenA)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { tenantId: tenantA, userId: userA.id })
  })
})

test('HTTP cross-tenant cookie replay is rejected in both directions', async () => {
  await withApp({}, async base => {
    const replayAtoB = await call(base, tenantB, tokenA)
    assert.equal(replayAtoB.status, 401)
    assert.match((await replayAtoB.json()).error, /Sign in required/)

    const replayBtoA = await call(base, tenantA, tokenB)
    assert.equal(replayBtoA.status, 401)
    assert.match((await replayBtoA.json()).error, /Sign in required/)
  })
})

test('HTTP requests reject suspended tenant and inactive membership', async t => {
  await t.test('suspended tenant', async () => {
    await withApp({ tenantStatuses: { [tenantA]: 'suspended' } }, async base => {
      const response = await call(base, tenantA, tokenA)
      assert.equal(response.status, 403)
      assert.match((await response.json()).error, /Tenant is not active/)
    })
  })
  await t.test('inactive membership', async () => {
    await withApp({ membershipStatuses: { [tenantA]: 'inactive' } }, async base => {
      const response = await call(base, tenantA, tokenA)
      assert.equal(response.status, 403)
      assert.match((await response.json()).error, /Active tenant membership/)
    })
  })
})

test('HTTP requests reject missing tenant header before authentication', async () => {
  await withApp({}, async base => {
    const response = await fetch(base + '/api/workspace', { headers: { cookie: `recruitos_session=${tokenA}` } })
    assert.equal(response.status, 400)
    assert.match((await response.json()).error, /Tenant context is required/)
  })
})

test('future subscription start blocks workspace but leaves billing recovery available', async () => {
  const startsAt = new Date(Date.now() + 60_000).toISOString()
  await withApp({
    tenantPlans: { [tenantA]: 'starter' },
    subscriptions: { [tenantA]: [{ status: 'active', starts_at: startsAt, ends_at: null }] },
  }, async base => {
    const workspace = await call(base, tenantA, tokenA)
    assert.equal(workspace.status, 402)
    assert.match((await workspace.json()).error, /subscription is inactive or expired/)
    const billing = await fetch(base + '/api/subscription', { headers: { 'x-recruitos-tenant-id': tenantA, cookie: `recruitos_session=${tokenA}` } })
    assert.equal(billing.status, 200)
  })
})

test('inactive plan blocks tenant access and AI-disabled plan blocks AI endpoints', async t => {
  await t.test('inactive plan', async () => {
    await withApp({
      tenantPlans: { [tenantA]: 'starter' },
      plans: { starter: { code: 'starter', name: 'Starter', active: false, features: { ai_suite: true } } },
    }, async base => {
      const response = await call(base, tenantA, tokenA)
      assert.equal(response.status, 403)
      assert.match((await response.json()).error, /Tenant plan is unavailable/)
    })
  })
  await t.test('AI disabled', async () => {
    await withApp({
      tenantPlans: { [tenantA]: 'starter' },
      plans: { starter: { code: 'starter', name: 'Starter', active: true, features: { ai_suite: false } } },
    }, async base => {
      const response = await fetch(base + '/api/ai/interview', { headers: { 'x-recruitos-tenant-id': tenantA, cookie: `recruitos_session=${tokenA}` } })
      assert.equal(response.status, 403)
      assert.match((await response.json()).error, /AI Suite is not included/)
    })
  })
})

test('cancelled paid subscription retains workspace until end date but disables AI', async () => {
  const endsAt = new Date(Date.now() + 60_000).toISOString()
  const startsAt = new Date(Date.now() - 60_000).toISOString()
  await withApp({
    tenantPlans: { [tenantA]: 'starter' },
    subscriptions: { [tenantA]: [{ status: 'cancelled', starts_at: startsAt, ends_at: endsAt }] },
    plans: { starter: { code: 'starter', name: 'Starter', active: true, features: { ai_suite: true } } },
  }, async base => {
    const workspace = await call(base, tenantA, tokenA)
    assert.equal(workspace.status, 200)
    const ai = await fetch(base + '/api/ai/interview', { headers: { 'x-recruitos-tenant-id': tenantA, cookie: `recruitos_session=${tokenA}` } })
    assert.equal(ai.status, 403)
    assert.match((await ai.json()).error, /AI Suite is not included/)
  })
})

test('paid tenant with missing subscription fails closed while Billing remains reachable', async () => {
  await withApp({
    tenantPlans: { [tenantA]: 'starter' },
    subscriptions: { [tenantA]: [] },
    plans: { starter: { code: 'starter', name: 'Starter', active: true, features: { ai_suite: true } } },
  }, async base => {
    const workspace = await call(base, tenantA, tokenA)
    assert.equal(workspace.status, 402)
    const billing = await fetch(base + '/api/subscription', { headers: { 'x-recruitos-tenant-id': tenantA, cookie: `recruitos_session=${tokenA}` } })
    assert.equal(billing.status, 200)
    const ai = await fetch(base + '/api/ai/interview', { headers: { 'x-recruitos-tenant-id': tenantA, cookie: `recruitos_session=${tokenA}` } })
    assert.equal(ai.status, 403)
  })
})
