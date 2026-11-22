import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { promisify } from 'node:util'
import { scrypt as scryptCallback, createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const scrypt = promisify(scryptCallback)
const tenantA = '11111111-1111-4111-8111-111111111111'
const tenantB = '22222222-2222-4222-8222-222222222222'
const tenantC = '33333333-3333-4333-8333-333333333333'
const appUserId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'

async function unusedPort() {
  const server = createNetServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}

function createSupabaseMock(seedRows = []) {
  const rows = new Map()
  let failProvisionFinalize = false
  let failSessionUpsert = false
  let failAuditWrite = false
  const paymentEvents = []
  const paymentEventKeys = new Set()
  for (const row of seedRows) { row.__table = row.store_key ? 'workspace_stores' : row.token_digest && row.email && row.role_code ? 'platform_tenant_invitations' : row.app_user_id ? 'platform_tenant_memberships' : row.code ? 'platform_plans' : row.plan_code && row.tenant_id ? 'platform_subscriptions' : 'platform_tenants'; rows.set(rowKey(row), row) }
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://mock-supabase')
    if (!url.pathname.startsWith('/rest/v1/')) {
      response.writeHead(404).end()
      return
    }
    const table = url.pathname.slice('/rest/v1/'.length)
    if (table.startsWith('rpc/')) {
      const rpcName = table.slice(4)
      let body = ''
      for await (const chunk of request) body += chunk
      const args = body ? JSON.parse(body) : {}
      const tenant = rows.get(`platform_tenants:${args.p_tenant_id}`)
      if (rpcName === 'recruitos_process_cashfree_payment_event') {
        paymentEvents.push(args)
        const duplicate = paymentEventKeys.has(args.p_event_key)
        paymentEventKeys.add(args.p_event_key)
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ accepted: true, duplicate, outcome: duplicate ? 'duplicate_event' : 'processed' }))
        return
      }
      if (rpcName === 'recruitos_begin_tenant_owner_provisioning') {
        if (!tenant || tenant.status !== 'pending') {
          response.writeHead(409, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: '55000', message: 'tenant is missing or not pending' }))
          return
        }
        tenant.status = 'provisioning'
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(args.p_tenant_id))
        return
      }
      if (rpcName === 'recruitos_provision_tenant_owner') {
        if (failProvisionFinalize) {
          response.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'XX000', message: 'simulated finalization failure' }))
          return
        }
        if (!tenant || tenant.status !== 'provisioning') {
          response.writeHead(409, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: '55000', message: 'tenant is not provisioning' }))
          return
        }
        const membership = { tenant_id: args.p_tenant_id, app_user_id: args.p_app_user_id, email: args.p_email, role_code: 'owner', status: 'active' }
        membership.__table = 'platform_tenant_memberships'
        rows.set(rowKey(membership), membership)
        tenant.status = 'active'
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([{ tenant_id: args.p_tenant_id, tenant_status: 'active', membership_id: '33333333-3333-4333-8333-333333333333' }]))
        return
      }
      if (rpcName === 'recruitos_cancel_tenant_owner_provisioning') {
        const cancelled = Boolean(tenant && tenant.status === 'provisioning')
        if (cancelled) tenant.status = 'pending'
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(cancelled))
        return
      }
      if (rpcName === 'recruitos_accept_tenant_invitation') {
        const invitation = rows.get(`platform_tenant_invitations:${args.p_invitation_id}`)
        if (!invitation || invitation.status !== 'pending' || invitation.token_digest !== args.p_token_digest || invitation.email !== args.p_email || new Date(invitation.expires_at).getTime() <= Date.now()) {
          response.writeHead(409, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: '55000', message: 'invitation is invalid or expired' }))
          return
        }
        invitation.status = 'accepted'
        invitation.accepted_by_app_user_id = args.p_app_user_id
        invitation.accepted_at = new Date().toISOString()
        const membershipRow = { tenant_id: invitation.tenant_id, app_user_id: args.p_app_user_id, email: args.p_email, role_code: invitation.role_code, status: 'active' }
        membershipRow.__table = 'platform_tenant_memberships'
        rows.set(rowKey(membershipRow), membershipRow)
        const rpcMembership = { tenant_id: invitation.tenant_id, membership_id: '66666666-6666-4666-8666-666666666666', role_code: invitation.role_code }
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([rpcMembership]))
        return
      }
      if (rpcName === 'recruitos_upsert_tenant_session') {
        if (failSessionUpsert) { response.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'XX000', message: 'simulated session persistence failure' })); return }

        const session = { tenant_id: args.p_tenant_id, token_digest: args.p_token_digest, app_user_id: args.p_app_user_id, expires_at: args.p_expires_at, __table: 'platform_tenant_sessions' }
        rows.set(rowKey(session), session)
        response.writeHead(200, { 'Content-Type': 'application/json' }).end('null')
        return
      }
      if (rpcName === 'recruitos_revoke_tenant_session') {
        const key = rowKey({ tenant_id: args.p_tenant_id, token_digest: args.p_token_digest })
        const revoked = rows.delete(key)
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(revoked))
        return
      }
      if (rpcName === 'recruitos_create_tenant_notification') {
        response.writeHead(200, { 'Content-Type': 'application/json' }).end('null')
        return
      }
      if (rpcName === 'recruitos_revoke_tenant_user_sessions') {
        let count = 0
        for (const [key, row] of rows) if (row.__table === 'platform_tenant_sessions' && row.tenant_id === args.p_tenant_id && row.app_user_id === args.p_app_user_id) { rows.delete(key); count += 1 }
        response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(count))
        return
      }
      response.writeHead(404, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: 'Unknown RPC.' }))
      return
    }
    const filters = Object.fromEntries([...url.searchParams.entries()].filter(([key]) => key !== 'select' && key !== 'on_conflict'))
    const matches = [...rows.values()].filter(row => row.__table === table && Object.entries(filters).every(([key, value]) => { if (value.startsWith('eq.')) return row[key] === value.slice(3); if (value.startsWith('gt.')) return String(row[key] || '') > value.slice(3); return row[key] === value }))
    if (request.method === 'GET') {
      const single = request.headers.accept?.includes('application/vnd.pgrst.object+json')
      if (single && matches.length === 0) {
        response.writeHead(406, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'PGRST116', details: 'No rows found', hint: null, message: 'JSON object requested, no rows returned' }))
        return
      }
      response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(single ? matches[0] : matches))
      return
    }
    if (request.method === 'PATCH' && table === 'platform_tenant_invitations') {
      let body = ''
      for await (const chunk of request) body += chunk
      const updates = JSON.parse(body)
      for (const row of matches) Object.assign(row, updates)
      response.writeHead(204).end()
      return
    }
    if (request.method === 'POST' && ['workspace_stores', 'platform_admin_audit_events'].includes(table)) {
      let body = ''
      for await (const chunk of request) body += chunk
      const row = JSON.parse(body)
      if (failAuditWrite && table === 'workspace_stores' && row.store_key === 'audit-events') { response.writeHead(500, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: 'simulated audit write failure' })); return }
      row.__table = table
      rows.set(rowKey(row), row)
      response.writeHead(204).end()
      return
    }
    response.writeHead(405, { 'Content-Type': 'application/json' }).end(JSON.stringify({ message: 'Unsupported mock request.' }))
  })
  return { server, rows, paymentEvents, setFailProvisionFinalize(value) { failProvisionFinalize = Boolean(value) }, setFailSessionUpsert(value) { failSessionUpsert = Boolean(value) }, setFailAuditWrite(value) { failAuditWrite = Boolean(value) } }
}

function rowKey(row) {
  if (row.tenant_id && row.store_key) return `workspace_stores:${row.tenant_id}:${row.store_key}`
  if (row.__table === 'platform_tenant_invitations' || (row.token_digest && row.email && row.role_code && row.id)) return `platform_tenant_invitations:${row.id}`
  if (row.id) return `platform_tenants:${row.id}`
  if (row.tenant_id && row.token_digest) return `platform_tenant_sessions:${row.tenant_id}:${row.token_digest}`
  if (row.tenant_id && row.app_user_id) return `platform_tenant_memberships:${row.tenant_id}:${row.app_user_id}`
  return JSON.stringify(row)
}

async function waitForApi(base, child, logs) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`API server exited early.\n${logs.join('')}`)
    try {
      const response = await fetch(base + '/api/health')
      if (response.ok) return
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error(`API server did not become ready.\n${logs.join('')}`)
}

test('tenant login, session, cross-tenant replay and logout use actual API routes with Supabase mock', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-tenant-auth-http-'))
  const apiPort = await unusedPort()
  const supabasePort = await unusedPort()
  const apiBase = `http://127.0.0.1:${apiPort}`
  const supabaseUrl = `http://127.0.0.1:${supabasePort}`
  const password = 'Tenant-owner-password-123!'
  const salt = '0123456789abcdef0123456789abcdef'
  const passwordHash = (await scrypt(password, salt, 64)).toString('hex')
  const tenantUser = { id: appUserId, name: 'Tenant A Owner', email: 'owner-a@example.test', roleId: 'owner', isOwner: true, isPlatformAdmin: true, reportsToId: null, salt, passwordHash, active: true, createdAt: new Date().toISOString() }
  const seed = [
    { tenant_id: tenantA, store_key: 'users', payload: [tenantUser] },
    { tenant_id: tenantA, store_key: 'roles', payload: [] },
    { tenant_id: tenantA, store_key: 'sessions', payload: [] },
    { tenant_id: tenantB, store_key: 'users', payload: [] },
    { tenant_id: tenantB, store_key: 'roles', payload: [] },
    { tenant_id: tenantB, store_key: 'sessions', payload: [] },
    { tenant_id: tenantC, store_key: 'users', payload: [{ id: 'existing-user' }] },
    { tenant_id: tenantC, store_key: 'roles', payload: [] },
    { tenant_id: tenantC, store_key: 'sessions', payload: [] },
    { id: tenantC, status: 'provisioning', plan_code: 'free' },
    { id: tenantA, status: 'active', plan_code: 'free' },
    { id: tenantB, status: 'pending', plan_code: 'free' },
    { code: 'free', name: 'Free', active: true, seat_limit: 5, storage_limit_bytes: 1000000, active_job_limit: 10, candidate_limit: 100, monthly_ai_credits: 0, monthly_price_inr: 0, annual_price_inr: 0, features: { ai_suite: false } },
    { tenant_id: tenantA, app_user_id: appUserId, role_code: 'owner', status: 'active' },
  ]
  const mock = createSupabaseMock(seed)
  await new Promise(resolve => mock.server.listen(supabasePort, '127.0.0.1', resolve))
  const logs = []
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      RECRUITOS_API_PORT: String(apiPort),
      RECRUITOS_DATA_FILE: join(directory, 'users.json'),
      RECRUITOS_TENANT_ID: tenantA,
      RECRUITOS_REQUIRE_TENANT_CONTEXT: 'true',
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SECRET_KEY: 'test-secret-key',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', chunk => logs.push(chunk.toString()))
  child.stderr.on('data', chunk => logs.push(chunk.toString()))

  try {
    await waitForApi(apiBase, child, logs)
    const login = await fetch(apiBase + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-recruitos-tenant-id': tenantA },
      body: JSON.stringify({ email: tenantUser.email, password }),
    })
    assert.equal(login.status, 200)
    const loginBody = await login.json()
    assert.equal(loginBody.tenantId, tenantA)
    assert.equal(loginBody.user.id, appUserId)
    const cookie = login.headers.get('set-cookie').split(';')[0]
    const token = cookie.split('=')[1]

    const storedSessionsA = [...mock.rows.values()].filter(row => row.__table === 'platform_tenant_sessions' && row.tenant_id === tenantA)
    assert.equal(storedSessionsA.length, 1)
    assert.notEqual(storedSessionsA[0].token_digest, decodeURIComponent(token))
    assert.match(storedSessionsA[0].token_digest, /^[a-f0-9]{64}$/)

    const sessionA = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantA, cookie } })
    assert.equal(sessionA.status, 200)
    assert.equal((await sessionA.json()).user.id, appUserId)

    const replayB = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantB, cookie } })
    assert.equal(replayB.status, 401)

    const platformLogin = await fetch(apiBase + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: tenantUser.email, password }),
    })
    assert.equal(platformLogin.status, 200)
    assert.equal((await platformLogin.json()).platformAdminSession, true)
    const platformCookie = platformLogin.headers.get('set-cookie').split(';')[0]

    const ownerInput = { name: 'Tenant B Owner', email: 'owner-b@example.test', password: 'Tenant-B-owner-password-123!' }
    mock.setFailProvisionFinalize(true)
    const failedProvision = await fetch(apiBase + `/api/platform/tenants/${tenantB}/provision-owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: platformCookie },
      body: JSON.stringify(ownerInput),
    })
    assert.equal(failedProvision.status, 503)
    assert.equal(mock.rows.get(`platform_tenants:${tenantB}`).status, 'pending')
    assert.deepEqual(mock.rows.get(`workspace_stores:${tenantB}:users`).payload, [])
    mock.setFailProvisionFinalize(false)
    mock.rows.get(`platform_tenants:${tenantB}`).status = 'provisioning'
    const recovery = await fetch(apiBase + `/api/platform/tenants/${tenantB}/cancel-provisioning`, {
      method: 'POST', headers: { cookie: platformCookie },
    })
    assert.equal(recovery.status, 200, await recovery.clone().text())
    assert.equal((await recovery.json()).status, 'pending')
    assert.equal(mock.rows.get(`platform_tenants:${tenantB}`).status, 'pending')
    const guardedRecovery = await fetch(apiBase + `/api/platform/tenants/${tenantC}/cancel-provisioning`, {
      method: 'POST', headers: { cookie: platformCookie },
    })
    assert.equal(guardedRecovery.status, 409)
    assert.equal(mock.rows.get(`platform_tenants:${tenantC}`).status, 'provisioning')

    const provision = await fetch(apiBase + `/api/platform/tenants/${tenantB}/provision-owner`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie: platformCookie },
      body: JSON.stringify(ownerInput),
    })
    assert.equal(provision.status, 201, await provision.clone().text())
    const provisioned = await provision.json()
    assert.equal(provisioned.tenantId, tenantB)
    assert.equal(provisioned.membership.status, 'active')
    assert.equal(mock.rows.get(`platform_tenants:${tenantB}`).status, 'active')
    assert.equal(mock.rows.get(`platform_tenant_memberships:${tenantB}:${provisioned.user.id}`).role_code, 'owner')
    const provisionAudit = [...mock.rows.values()].find(row => row.__table === 'platform_admin_audit_events' && row.action === 'tenant.owner_provisioned')
    assert.equal(provisionAudit.target_tenant_id, tenantB)
    assert.equal(provisionAudit.entity_type, 'Tenant')
    assert.equal(provisionAudit.entity_id, tenantB)

    const tenantBcookie = provision.headers.get('set-cookie').split(';')[0]
    const provisionedSession = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantB, cookie: tenantBcookie } })
    assert.equal(provisionedSession.status, 200)
    assert.equal((await provisionedSession.json()).user.email, 'owner-b@example.test')

    const replayOwnerBToA = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantA, cookie: tenantBcookie } })
    assert.equal(replayOwnerBToA.status, 401)

    const crossTenantLogout = await fetch(apiBase + '/api/auth/logout', { method: 'POST', headers: { 'x-recruitos-tenant-id': tenantA, cookie: tenantBcookie } })
    assert.equal(crossTenantLogout.status, 200)
    const ownerBStillValid = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantB, cookie: tenantBcookie } })
    assert.equal(ownerBStillValid.status, 200)

    const logoutB = await fetch(apiBase + '/api/auth/logout', { method: 'POST', headers: { 'x-recruitos-tenant-id': tenantB, cookie: tenantBcookie } })
    assert.equal(logoutB.status, 200)
    const afterLogoutB = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantB, cookie: tenantBcookie } })
    assert.equal(afterLogoutB.status, 401)

    const logoutA = await fetch(apiBase + '/api/auth/logout', { method: 'POST', headers: { 'x-recruitos-tenant-id': tenantA, cookie } })
    assert.equal(logoutA.status, 200)
    assert.equal((await logoutA.json()).tenantId, tenantA)

    const platformLogout = await fetch(apiBase + '/api/auth/logout', { method: 'POST', headers: { cookie: platformCookie } })
    assert.equal(platformLogout.status, 200)

    const afterLogoutA = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantA, cookie } })
    assert.equal(afterLogoutA.status, 401)
    assert.equal([...mock.rows.values()].filter(row => row.__table === 'platform_tenant_sessions' && row.tenant_id === tenantA).length, 0)
  } catch (error) {
    throw new Error(`${error.message}\nAPI logs:\n${logs.join('')}`)
  } finally {
    child.kill('SIGTERM')
    await new Promise(resolve => { const timeout = setTimeout(resolve, 5_000); child.once('exit', () => { clearTimeout(timeout); resolve() }) })
    await new Promise(resolve => mock.server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})


test('invitation acceptance succeeds and returns sign-in fallback if durable session creation fails', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-invitation-accept-http-'))
  const apiPort = await unusedPort()
  const supabasePort = await unusedPort()
  const apiBase = `http://127.0.0.1:${apiPort}`
  const supabaseUrl = `http://127.0.0.1:${supabasePort}`
  const tokenSuccess = 'invitation-token-success-1234567890'
  const tokenSessionFail = 'invitation-token-session-fail-1234567890'
  const tokenExpired = 'invitation-token-expired-1234567890'\n  const tokenAuditFail = 'invitation-token-audit-fail-1234567890'
  const now = new Date().toISOString()
  const seed = [
    { tenant_id: tenantA, store_key: 'users', payload: [] },
    { tenant_id: tenantA, store_key: 'roles', payload: [] },
    { tenant_id: tenantA, store_key: 'sessions', payload: [] },
    { id: tenantA, status: 'active', plan_code: 'free' },
    { code: 'free', name: 'Free', active: true, seat_limit: 5, storage_limit_bytes: 1000000, active_job_limit: 10, candidate_limit: 100, monthly_ai_credits: 0, monthly_price_inr: 0, annual_price_inr: 0, features: { ai_suite: false } },
    { id: '44444444-4444-4444-8444-444444444444', tenant_id: tenantA, email: 'accepted@example.test', role_code: 'viewer', app_role_id: 'viewer', token_digest: createHash('sha256').update(tokenSuccess).digest('hex'), status: 'pending', expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), invited_by_app_user_id: null, created_at: now },
    { id: '55555555-5555-4555-8555-555555555555', tenant_id: tenantA, email: 'accepted-fallback@example.test', role_code: 'viewer', app_role_id: 'viewer', token_digest: createHash('sha256').update(tokenSessionFail).digest('hex'), status: 'pending', expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), invited_by_app_user_id: null, created_at: now },
    { id: '77777777-7777-4777-8777-777777777777', tenant_id: tenantA, email: 'expired@example.test', role_code: 'viewer', app_role_id: 'viewer', token_digest: createHash('sha256').update(tokenExpired).digest('hex'), status: 'pending', expires_at: new Date(Date.now() - 1000).toISOString(), invited_by_app_user_id: null, created_at: now },
    { id: '88888888-8888-4888-8888-888888888888', tenant_id: tenantA, email: 'accepted-audit-fallback@example.test', role_code: 'viewer', app_role_id: 'viewer', token_digest: createHash('sha256').update(tokenAuditFail).digest('hex'), status: 'pending', expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), invited_by_app_user_id: null, created_at: now },
  ]
  const mock = createSupabaseMock(seed)
  await new Promise(resolve => mock.server.listen(supabasePort, '127.0.0.1', resolve))
  const logs = []
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      RECRUITOS_API_PORT: String(apiPort),
      RECRUITOS_DATA_FILE: join(directory, 'users.json'),
      RECRUITOS_TENANT_ID: tenantA,
      RECRUITOS_REQUIRE_TENANT_CONTEXT: 'true',
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SECRET_KEY: 'test-secret-key',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', chunk => logs.push(chunk.toString()))
  child.stderr.on('data', chunk => logs.push(chunk.toString()))
  try {
    await waitForApi(apiBase, child, logs)
    const expiredInvitation = await fetch(apiBase + '/api/team/invitations/accept', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenExpired, name: 'Expired User', password: 'Strong-Invitation-Password-000!' }),
    })
    assert.equal(expiredInvitation.status, 410)
    assert.equal(mock.rows.get('platform_tenant_invitations:77777777-7777-4777-8777-777777777777').status, 'expired')
    const accepted = await fetch(apiBase + '/api/team/invitations/accept', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenSuccess, name: 'Accepted User', password: 'Strong-Invitation-Password-123!' }),
    })
    assert.equal(accepted.status, 201, await accepted.clone().text())
    const acceptedBody = await accepted.json()
    assert.equal(acceptedBody.sessionCreated, true)
    assert.equal(acceptedBody.tenantId, tenantA)
    assert.equal(acceptedBody.membership.role_code, 'viewer')
    assert.ok(accepted.headers.get('set-cookie'))
    assert.equal(mock.rows.get('platform_tenant_invitations:44444444-4444-4444-8444-444444444444').status, 'accepted')
    const acceptedCookie = accepted.headers.get('set-cookie').split(';')[0]
    const session = await fetch(apiBase + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantA, cookie: acceptedCookie } })
    assert.equal(session.status, 200)
    assert.equal((await session.json()).user.email, 'accepted@example.test')
    const reusedToken = await fetch(apiBase + '/api/team/invitations/accept', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenSuccess, name: 'Second User', password: 'Strong-Invitation-Password-789!' }),
    })
    assert.equal(reusedToken.status, 404)

    mock.setFailSessionUpsert(true)
    const acceptedWithoutSession = await fetch(apiBase + '/api/team/invitations/accept', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenSessionFail, name: 'Fallback User', password: 'Strong-Invitation-Password-456!' }),
    })
    assert.equal(acceptedWithoutSession.status, 201, await acceptedWithoutSession.clone().text())
    const fallbackBody = await acceptedWithoutSession.json()
    assert.equal(fallbackBody.sessionCreated, false)
    assert.match(fallbackBody.message, /Please sign in/)
    assert.equal(acceptedWithoutSession.headers.get('set-cookie'), null)
    assert.equal(mock.rows.get('platform_tenant_invitations:55555555-5555-4555-8555-555555555555').status, 'accepted')
    const storedUsers = mock.rows.get(`workspace_stores:${tenantA}:users`).payload
    assert.ok(storedUsers.some(user => user.email === 'accepted-fallback@example.test'))
    mock.setFailSessionUpsert(false)
    mock.setFailAuditWrite(true)
    const acceptedAfterAuditFailure = await fetch(apiBase + '/api/team/invitations/accept', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: tokenAuditFail, name: 'Audit Fallback User', password: 'Strong-Invitation-Password-999!' }),
    })
    assert.equal(acceptedAfterAuditFailure.status, 201, await acceptedAfterAuditFailure.clone().text())
    const auditFallbackBody = await acceptedAfterAuditFailure.json()
    assert.equal(auditFallbackBody.sessionCreated, true)
    assert.equal(auditFallbackBody.auditLogged, false)
    assert.match(auditFallbackBody.message, /Continue to your workspace/)
    assert.ok(acceptedAfterAuditFailure.headers.get('set-cookie'))
  } catch (error) {
    throw new Error(`${error.message}\nAPI logs:\n${logs.join('')}`)
  } finally {
    child.kill('SIGTERM')
    await new Promise(resolve => { const timeout = setTimeout(resolve, 5_000); child.once('exit', () => { clearTimeout(timeout); resolve() }) })
    await new Promise(resolve => mock.server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})

test('Cashfree webhook HTTP route verifies raw-body signature and forwards idempotent events', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-cashfree-webhook-http-'))
  const apiPort = await unusedPort()
  const supabasePort = await unusedPort()
  const apiBase = `http://127.0.0.1:${apiPort}`
  const supabaseUrl = `http://127.0.0.1:${supabasePort}`
  const mock = createSupabaseMock([])
  await new Promise(resolve => mock.server.listen(supabasePort, '127.0.0.1', resolve))
  const logs = []
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      RECRUITOS_API_PORT: String(apiPort),
      RECRUITOS_DATA_FILE: join(directory, 'users.json'),
      SUPABASE_URL: supabaseUrl,
      SUPABASE_SECRET_KEY: 'test-secret-key',
      RECRUITOS_CASHFREE_CLIENT_ID: 'sandbox-client',
      RECRUITOS_CASHFREE_CLIENT_SECRET: 'sandbox-secret',
      RECRUITOS_CASHFREE_ENV: 'sandbox',
      RECRUITOS_CASHFREE_WEBHOOK_SECRET: 'webhook-secret',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  child.stdout.on('data', chunk => logs.push(chunk.toString()))
  child.stderr.on('data', chunk => logs.push(chunk.toString()))
  try {
    await waitForApi(apiBase, child, logs)
    const rawBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS',
      data: {
        order: { order_id: 'order-webhook-1', order_amount: 149, order_currency: 'INR' },
        payment: { cf_payment_id: 987, payment_status: 'SUCCESS', payment_amount: 149, payment_currency: 'INR', payment_time: '2026-11-22T10:00:00Z' },
      },
    })
    const timestamp = '1730000000'
    const signature = createHmac('sha256', 'webhook-secret').update(timestamp + rawBody).digest('base64')
    const invalid = await fetch(apiBase + '/api/webhooks/cashfree', {
      method: 'POST', headers: { 'x-webhook-signature': 'invalid', 'x-webhook-timestamp': timestamp, 'Content-Type': 'application/json' }, body: rawBody,
    })
    assert.equal(invalid.status, 401)
    assert.equal(mock.paymentEvents.length, 0)

    const valid = await fetch(apiBase + '/api/webhooks/cashfree', {
      method: 'POST', headers: { 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp, 'Content-Type': 'application/json' }, body: rawBody,
    })
    assert.equal(valid.status, 200, await valid.clone().text())
    const validBody = await valid.json()
    assert.equal(validBody.ok, true)
    assert.equal(validBody.result.outcome, 'processed')
    assert.equal(mock.paymentEvents.length, 1)
    assert.equal(mock.paymentEvents[0].p_event_key, 'cashfree:987:PAYMENT_SUCCESS')
    assert.equal(mock.paymentEvents[0].p_order_id, 'order-webhook-1')
    assert.equal(mock.paymentEvents[0].p_amount, 149)

    const repeated = await fetch(apiBase + '/api/webhooks/cashfree', {
      method: 'POST', headers: { 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp, 'Content-Type': 'application/json' }, body: rawBody,
    })
    assert.equal(repeated.status, 200)
    assert.equal((await repeated.json()).result.duplicate, true)
    assert.equal(mock.paymentEvents.length, 2)
  } catch (error) {
    throw new Error(`${error.message}\nAPI logs:\n${logs.join('')}`)
  } finally {
    child.kill('SIGTERM')
    await new Promise(resolve => { const timeout = setTimeout(resolve, 5_000); child.once('exit', () => { clearTimeout(timeout); resolve() }) })
    await new Promise(resolve => mock.server.close(resolve))
    await rm(directory, { recursive: true, force: true })
  }
})
