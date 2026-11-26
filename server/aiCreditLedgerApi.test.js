import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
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

test('AI credit ledger API enforces owner access, validates adjustments, and is idempotent', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-ai-ledger-api-'))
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

  const unauthenticated = await fetch(baseUrl + '/api/billing/ai-ledger')
  assert.equal(unauthenticated.status, 401)

  const setup = await fetch(baseUrl + '/api/auth/setup', { method: 'POST', ...json({ name: 'Ledger Owner', email: 'owner@example.test', password: 'SecurePassword123!' }) })
  assert.equal(setup.status, 201, await setup.text())
  const ownerCookie = cookieFrom(setup)
  assert.ok(ownerCookie)

  const createdMember = await fetch(baseUrl + '/api/users', { method: 'POST', headers: { ...json({ name: 'Recruiter', email: 'recruiter@example.test', password: 'RecruiterPass123!', roleId: 'recruiter' }).headers, Cookie: ownerCookie }, body: JSON.stringify({ name: 'Recruiter', email: 'recruiter@example.test', password: 'RecruiterPass123!', roleId: 'recruiter' }) })
  assert.equal(createdMember.status, 201, await createdMember.text())

  const memberLogin = await fetch(baseUrl + '/api/auth/login', { method: 'POST', ...json({ email: 'recruiter@example.test', password: 'RecruiterPass123!' }) })
  assert.equal(memberLogin.status, 200)
  const memberCookie = cookieFrom(memberLogin)
  const memberLedger = await fetch(baseUrl + '/api/billing/ai-ledger', { headers: { Cookie: memberCookie } })
  assert.equal(memberLedger.status, 403)

  const ownerLedger = await fetch(baseUrl + '/api/billing/ai-ledger', { headers: { Cookie: ownerCookie } })
  assert.equal(ownerLedger.status, 200)
  const initial = await ownerLedger.json()
  assert.equal(initial.totalEntries, 0)
  assert.ok(initial.summary)

  const invalidAdjustment = await fetch(baseUrl + '/api/billing/ai-ledger', { method: 'POST', headers: { ...json({ creditsDelta: 0, reason: 'Invalid adjustment' }).headers, Cookie: ownerCookie }, body: JSON.stringify({ creditsDelta: 0, reason: 'Invalid adjustment' }) })
  assert.equal(invalidAdjustment.status, 400)

  const adjustmentPayload = { creditsDelta: 25, reason: 'Support credit grant', idempotencyKey: 'test-adjustment-001' }
  const firstAdjustment = await fetch(baseUrl + '/api/billing/ai-ledger', { method: 'POST', headers: { ...json(adjustmentPayload).headers, Cookie: ownerCookie }, body: JSON.stringify(adjustmentPayload) })
  assert.equal(firstAdjustment.status, 201)
  const firstResult = await firstAdjustment.json()
  assert.equal(firstResult.duplicate, false)
  assert.equal(firstResult.entry.creditsDelta, 25)

  const duplicateAdjustment = await fetch(baseUrl + '/api/billing/ai-ledger', { method: 'POST', headers: { ...json(adjustmentPayload).headers, Cookie: ownerCookie }, body: JSON.stringify(adjustmentPayload) })
  assert.equal(duplicateAdjustment.status, 200)
  const duplicateResult = await duplicateAdjustment.json()
  assert.equal(duplicateResult.duplicate, true)
  assert.equal(duplicateResult.entry.id, firstResult.entry.id)

  const audit = await fetch(baseUrl + '/api/audit', { headers: { Cookie: ownerCookie } })
  assert.equal(audit.status, 200)
  const auditBody = await audit.json()
  assert.equal(auditBody.events.filter((event) => event.entityType === 'AI credit ledger' && event.action === 'adjusted').length, 1)

  const finalLedger = await fetch(baseUrl + '/api/billing/ai-ledger', { headers: { Cookie: ownerCookie } })
  const finalBody = await finalLedger.json()
  assert.equal(finalBody.totalEntries, 1)
  assert.equal(finalBody.summary.balanceByBucket.admin, 25)

  const backupResponse = await fetch(baseUrl + '/api/backup', { headers: { Cookie: ownerCookie } })
  assert.equal(backupResponse.status, 200)
  const backupPayload = (await backupResponse.json()).backup
  assert.equal(Array.isArray(backupPayload.aiCreditLedger), true)
  assert.equal(backupPayload.aiCreditLedger.length, 1)
  assert.equal(backupPayload.aiCreditLedger[0].idempotencyKey, 'admin-adjustment:test-adjustment-001')

  const restoreResponse = await fetch(baseUrl + '/api/backup/restore', { method: 'POST', headers: { ...json({ backup: backupPayload }).headers, Cookie: ownerCookie }, body: JSON.stringify({ backup: backupPayload }) })
  assert.equal(restoreResponse.status, 200, await restoreResponse.text())
  const restoredLedgerResponse = await fetch(baseUrl + '/api/billing/ai-ledger', { headers: { Cookie: ownerCookie } })
  assert.equal(restoredLedgerResponse.status, 200)
  const restoredLedgerBody = await restoredLedgerResponse.json()
  assert.equal(restoredLedgerBody.totalEntries, 1)
  assert.equal(restoredLedgerBody.summary.balanceByBucket.admin, 25)

  const malformedBackup = structuredClone(backupPayload)
  malformedBackup.aiCreditLedger = [{ creditsDelta: 'bad' }]
  const rejectedBackup = await fetch(baseUrl + '/api/backup/restore', { method: 'POST', headers: { ...json({ backup: malformedBackup }).headers, Cookie: ownerCookie }, body: JSON.stringify({ backup: malformedBackup }) })
  assert.equal(rejectedBackup.status, 400)

  const settingsPath = join(directory, 'settings.json')
  await writeFile(settingsPath, JSON.stringify({ billing: { aiCreditLedger: [
    { id: 'corrupt-ledger-row', type: 'usage', bucket: 'included', creditsDelta: 'not-an-integer',
      month: '2026-11', task: 'cv', idempotencyKey: 'corrupt-ledger-row', createdAt: new Date().toISOString() },
  ] } }))
  const corruptLedgerRead = await fetch(baseUrl + '/api/billing/ai-ledger', { headers: { Cookie: ownerCookie } })
  assert.equal(corruptLedgerRead.status, 500)

  if (child.exitCode !== null) assert.fail(`API process exited: ${stderr}`)
})
