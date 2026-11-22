import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function freePort() {
  const server = createServer()
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject))
  const port = server.address().port
  await new Promise((resolve) => server.close(resolve))
  return port
}

async function waitForApi(baseUrl, child) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`API exited early with code ${child.exitCode}`)
    try {
      const response = await fetch(baseUrl + '/api/health')
      if (response.ok) return
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('API did not become ready in time.')
}

const json = (body) => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const cookieFrom = (response) => response.headers.get('set-cookie')?.split(';')[0] || ''

test('platform admin endpoints require login and cloud persistence', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-platform-admin-api-'))
  const port = await freePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'test', RECRUITOS_API_PORT: String(port), RECRUITOS_DATA_FILE: join(directory, 'users.json'), SUPABASE_URL: '', SUPABASE_SECRET_KEY: '' },
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let stderr = ''
  child.stderr.on('data', (chunk) => { stderr += chunk.toString() })
  t.after(async () => {
    child.kill('SIGTERM')
    await new Promise((resolve) => { child.once('exit', resolve); setTimeout(resolve, 2_000) })
    await rm(directory, { recursive: true, force: true })
  })
  await waitForApi(baseUrl, child)

  const tenantOverride = await fetch(baseUrl + '/api/health', { headers: { 'X-Tenant-Id': 'attacker-selected-tenant' } })
  assert.equal(tenantOverride.status, 403)
  assert.equal((await tenantOverride.json()).error, 'Tenant context cannot be changed by the client.')

  const unauthenticated = await fetch(baseUrl + '/api/platform-admin/status')
  assert.equal(unauthenticated.status, 401)

  const setup = await fetch(baseUrl + '/api/auth/setup', { method: 'POST', ...json({ name: 'Workspace Owner', email: 'owner@example.test', password: 'SecurePassword123!' }) })
  assert.equal(setup.status, 201, await setup.text())
  const cookie = cookieFrom(setup)

  const status = await fetch(baseUrl + '/api/platform-admin/status', { headers: { Cookie: cookie } })
  assert.equal(status.status, 503)
  assert.equal((await status.json()).error.includes('cloud persistence'), true)

  const workspaceList = await fetch(baseUrl + '/api/platform-admin/workspaces', { headers: { Cookie: cookie } })
  assert.equal(workspaceList.status, 503)
  assert.equal((await workspaceList.json()).error.includes('cloud persistence'), true)

  const workspaceDetails = await fetch(baseUrl + '/api/platform-admin/workspaces/00000000-0000-4000-8000-000000000001/details', { headers: { Cookie: cookie } })
  assert.equal(workspaceDetails.status, 503)
  assert.equal((await workspaceDetails.json()).error.includes('cloud persistence'), true)
  const controls = await fetch(baseUrl + '/api/platform-admin/workspaces/00000000-0000-4000-8000-000000000001/controls', { headers: { Cookie: cookie } })
  assert.equal(controls.status, 503)
  const plan = await fetch(baseUrl + '/api/platform-admin/workspaces/00000000-0000-4000-8000-000000000001/plan', { method: 'PATCH', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ planId: 'growth', reason: 'test' }) })
  assert.equal(plan.status, 503)
  const trial = await fetch(baseUrl + '/api/platform-admin/workspaces/00000000-0000-4000-8000-000000000001/trial', { method: 'PATCH', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'extend', days: 7, reason: 'test' }) })
  assert.equal(trial.status, 503)
  const credits = await fetch(baseUrl + '/api/platform-admin/workspaces/00000000-0000-4000-8000-000000000001/credits', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ creditsDelta: 100, reason: 'test' }) })
  assert.equal(credits.status, 503)
  const audit = await fetch(baseUrl + '/api/platform-admin/workspaces/00000000-0000-4000-8000-000000000001/audit', { headers: { Cookie: cookie } })
  assert.equal(audit.status, 503)
  if (child.exitCode !== null) assert.fail(`API process exited: ${stderr}`)
})
