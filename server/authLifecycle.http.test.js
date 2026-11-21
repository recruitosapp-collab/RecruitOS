import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function unusedPort() {
  const server = createServer()
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  return port
}

async function waitForApi(base, child) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('API server exited early.')
    try {
      const response = await fetch(base + '/api/health')
      if (response.ok) return
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('API server did not become ready.')
}

test('production API setup, login, session and logout lifecycle works over HTTP', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-auth-http-'))
  const port = await unusedPort()
  const base = `http://127.0.0.1:${port}`
  const adminEmail = 'platform-admin@example.test'
  const password = 'A-strong-test-password-123'
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      RECRUITOS_API_PORT: String(port),
      RECRUITOS_DATA_FILE: join(directory, 'users.json'),
      RECRUITOS_PLATFORM_ADMIN_EMAILS: adminEmail,
      RECRUITOS_REQUIRE_TENANT_CONTEXT: 'true',
      SUPABASE_URL: '',
      SUPABASE_SECRET_KEY: '',
    },
    stdio: 'ignore',
  })

  try {
    await waitForApi(base, child)

    const setupStatus = await fetch(base + '/api/auth/setup-status')
    assert.equal(setupStatus.status, 200)
    assert.deepEqual(await setupStatus.json(), { setupRequired: true })

    const tenantSetupBlocked = await fetch(base + '/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-recruitos-tenant-id': '11111111-1111-4111-8111-111111111111' },
      body: JSON.stringify({ name: 'Tenant Owner', email: 'owner@example.test', password }),
    })
    assert.equal(tenantSetupBlocked.status, 403)

    const tenantHeaders = { 'Content-Type': 'application/json', 'x-recruitos-tenant-id': '11111111-1111-4111-8111-111111111111' }
    const tenantLogin = await fetch(base + '/api/auth/login', {
      method: 'POST', headers: tenantHeaders, body: JSON.stringify({ email: adminEmail, password }),
    })
    assert.equal(tenantLogin.status, 503)
    assert.match((await tenantLogin.json()).error, /cloud persistence/)

    const tenantSession = await fetch(base + '/api/auth/session', { headers: { 'x-recruitos-tenant-id': tenantHeaders['x-recruitos-tenant-id'] } })
    assert.equal(tenantSession.status, 503)

    const tenantLogout = await fetch(base + '/api/auth/logout', {
      method: 'POST', headers: { 'x-recruitos-tenant-id': tenantHeaders['x-recruitos-tenant-id'] },
    })
    assert.equal(tenantLogout.status, 503)

    const setup = await fetch(base + '/api/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Platform Admin', email: adminEmail, password }),
    })
    assert.equal(setup.status, 201)
    assert.equal((await setup.json()).user.isPlatformAdmin, true)
    const setupCookie = setup.headers.get('set-cookie')
    assert.match(setupCookie, /recruitos_session=/)

    const login = await fetch(base + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password }),
    })
    assert.equal(login.status, 200)
    assert.equal((await login.json()).platformAdminSession, true)
    const cookie = login.headers.get('set-cookie').split(';')[0]

    const session = await fetch(base + '/api/auth/session', { headers: { cookie } })
    assert.equal(session.status, 200)
    assert.equal((await session.json()).user.email, adminEmail)

    const logout = await fetch(base + '/api/auth/logout', {
      method: 'POST',
      headers: { cookie },
    })
    assert.equal(logout.status, 200)
    assert.equal((await logout.json()).platformAdminSession, true)

    const afterLogout = await fetch(base + '/api/auth/session', { headers: { cookie } })
    assert.equal(afterLogout.status, 401)
  } finally {
    child.kill('SIGTERM')
    await Promise.race([new Promise(resolve => child.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 5_000))])
    await rm(directory, { recursive: true, force: true })
  }
})
