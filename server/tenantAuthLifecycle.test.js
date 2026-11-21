import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer as createProbeServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'

const tenantId = '11111111-1111-4111-8111-111111111111'

async function unusedPort() {
  const probe = createProbeServer()
  await new Promise((resolveListen, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolveListen))
  const { port } = probe.address()
  await new Promise(resolveClose => probe.close(resolveClose))
  return port
}

test('tenant auth lifecycle fails closed without cloud membership persistence', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-tenant-auth-'))
  const port = await unusedPort()
  const origin = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, [resolve('server/index.js')], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'test', RECRUITOS_API_PORT: String(port), RECRUITOS_DATA_FILE: join(directory, 'users.json'), SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  child.stdout.on('data', chunk => { output += chunk.toString() })
  child.stderr.on('data', chunk => { output += chunk.toString() })

  try {
    let ready = false
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`API exited with code ${child.exitCode}.\n${output}`)
      try { ready = (await fetch(`${origin}/api/health`)).ok } catch {}
      if (ready) break
      await delay(100)
    }
    assert.equal(ready, true, `API did not become healthy.\n${output}`)

    const tenantHeaders = { 'x-recruitos-tenant-id': tenantId, 'Content-Type': 'application/json' }
    const setup = await fetch(`${origin}/api/auth/setup`, { method: 'POST', headers: tenantHeaders, body: JSON.stringify({ name: 'Tenant Owner', email: 'owner@example.test', password: 'test-password-12345' }) })
    assert.equal(setup.status, 403)
    assert.match((await setup.json()).error, /Platform Admin/)

    const login = await fetch(`${origin}/api/auth/login`, { method: 'POST', headers: tenantHeaders, body: JSON.stringify({ email: 'owner@example.test', password: 'test-password-12345' }) })
    assert.equal(login.status, 503)
    assert.match((await login.json()).error, /cloud persistence/)

    const session = await fetch(`${origin}/api/auth/session`, { headers: tenantHeaders })
    assert.equal(session.status, 503)
    assert.match((await session.json()).error, /cloud persistence/)

    const logout = await fetch(`${origin}/api/auth/logout`, { method: 'POST', headers: tenantHeaders })
    assert.equal(logout.status, 503)
    assert.match((await logout.json()).error, /cloud persistence/)
  } finally {
    child.kill('SIGTERM')
    await delay(100)
    if (child.exitCode === null) child.kill('SIGKILL')
    await rm(directory, { recursive: true, force: true })
  }
})
