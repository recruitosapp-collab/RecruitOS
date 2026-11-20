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

test('subscription API owner can start one no-card trial and switch back to Free', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-subscription-api-'))
  const port = await freePort()
  const baseUrl = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'test', RECRUITOS_API_PORT: String(port), RECRUITOS_DATA_FILE: join(directory, 'users.json') },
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

  const unauthorized = await fetch(baseUrl + '/api/billing/subscription')
  assert.equal(unauthorized.status, 401)

  const setup = await fetch(baseUrl + '/api/auth/setup', { method: 'POST', ...json({ name: 'Billing Owner', email: 'billing@example.test', password: 'SecurePassword123!' }) })
  assert.equal(setup.status, 201, await setup.text())
  const cookie = cookieFrom(setup)
  const initial = await fetch(baseUrl + '/api/billing/subscription', { headers: { Cookie: cookie } })
  assert.equal(initial.status, 200)
  const initialBody = await initial.json()
  assert.equal(initialBody.subscription.status, 'free')
  assert.equal(initialBody.trialPolicy.days, 14)
  assert.equal(initialBody.trialPolicy.noCardRequired, true)
  assert.equal(initialBody.trialPolicy.autoCharge, false)

  const startTrialPayload = { action: 'start_trial', planId: 'growth' }
  const trialResponse = await fetch(baseUrl + '/api/billing/subscription', { method: 'POST', headers: { ...json(startTrialPayload).headers, Cookie: cookie }, body: JSON.stringify(startTrialPayload) })
  assert.equal(trialResponse.status, 201, await trialResponse.text())
  const trial = await trialResponse.json()
  assert.equal(trial.subscription.status, 'trialing')
  assert.equal(trial.subscription.planId, 'growth')
  assert.equal(trial.entitlements.limits.activeJobs, 30)

  const secondTrial = await fetch(baseUrl + '/api/billing/subscription', { method: 'POST', headers: { ...json(startTrialPayload).headers, Cookie: cookie }, body: JSON.stringify(startTrialPayload) })
  assert.equal(secondTrial.status, 409)
  assert.equal((await secondTrial.json()).code, 'TRIAL_ALREADY_USED')

  const paidActivation = { action: 'change_plan', planId: 'professional' }
  const paidResponse = await fetch(baseUrl + '/api/billing/subscription', { method: 'POST', headers: { ...json(paidActivation).headers, Cookie: cookie }, body: JSON.stringify(paidActivation) })
  assert.equal(paidResponse.status, 409)
  assert.equal((await paidResponse.json()).code, 'CHECKOUT_UNAVAILABLE')

  const switchPayload = { action: 'switch_to_free' }
  const switchResponse = await fetch(baseUrl + '/api/billing/subscription', { method: 'POST', headers: { ...json(switchPayload).headers, Cookie: cookie }, body: JSON.stringify(switchPayload) })
  assert.equal(switchResponse.status, 200)
  const free = await switchResponse.json()
  assert.equal(free.subscription.status, 'free')
  assert.equal(free.subscription.planId, 'free')
  assert.equal(free.subscription.trialUsed, true)

  const afterSwitch = await fetch(baseUrl + '/api/billing/subscription', { headers: { Cookie: cookie } })
  assert.equal((await afterSwitch.json()).subscription.status, 'free')
  if (child.exitCode !== null) assert.fail(`API process exited: ${stderr}`)
})
