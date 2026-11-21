import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer as createProbeServer } from 'node:net'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'

async function unusedPort() {
  const probe = createProbeServer()
  await new Promise((resolveListen, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolveListen))
  const { port } = probe.address()
  await new Promise((resolveClose) => probe.close(resolveClose))
  return port
}

test('API stores uploads privately and includes them in authorized reads and backups', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'recruitos-private-api-'))
  const port = await unusedPort()
  const origin = `http://127.0.0.1:${port}`
  const dataDirectory = join(directory, 'data')
  const legacyDataUrl = `data:text/plain;base64,${Buffer.from('LEGACY FILE CONTENT').toString('base64')}`
  await mkdir(dataDirectory, { recursive: true })
  await writeFile(join(dataDirectory, 'documents.json'), JSON.stringify([{ id: 'legacy-private-storage-test', title: 'Legacy test', type: 'Invoice', fileName: 'legacy.txt', fileSize: 19, mimeType: 'text/plain', fileData: legacyDataUrl }]))
  const child = spawn(process.execPath, [resolve('server/index.js')], {
    cwd: process.cwd(),
    env: { ...process.env, RECRUITOS_API_PORT: String(port), RECRUITOS_DATA_FILE: join(directory, 'data', 'users.json') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let childOutput = ''
  child.stdout.on('data', (chunk) => { childOutput += chunk.toString() })
  child.stderr.on('data', (chunk) => { childOutput += chunk.toString() })
  let cookie = ''

  try {
    let ready = false
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if (child.exitCode !== null) throw new Error(`Test API exited with code ${child.exitCode}.\n${childOutput}`)
      try { ready = (await fetch(`${origin}/api/health`)).ok } catch {}
      if (ready) break
      await delay(100)
    }
    assert.equal(ready, true, `temporary API did not become healthy.\n${childOutput}`)

    const setup = await fetch(`${origin}/api/auth/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Storage Test Owner', email: 'storage-test@example.invalid', password: 'temporary-test-password-123' }) })
    assert.equal(setup.status, 201)
    cookie = setup.headers.get('set-cookie').split(';', 1)[0]

    const validInvoice = { id: 'invoice-api-test', invoice: 'INV-API-001', client: 'Test Client', amount: 1080, status: 'Sent', candidateIds: ['candidate-1'], lineItems: [{ candidateId: 'candidate-1', amount: 1000 }], subtotal: 1000, taxRate: 18, gstAmount: 180, tdsRate: 10, tdsAmount: 100, adjustments: [] }
    const workspace = { clients: [], requirements: [], candidates: [], interviews: [], workspaceData: { Agreements: [], Placements: [], Invoices: [validInvoice], Collections: [], Recruiters: [], Vendors: [] } }
    const savedWorkspace = await fetch(`${origin}/api/workspace`, { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace }) })
    assert.equal(savedWorkspace.status, 200, await savedWorkspace.text())
    const invalidInvoice = { ...validInvoice, amount: 1075 }
    const invalidWorkspace = { ...workspace, workspaceData: { ...workspace.workspaceData, Invoices: [invalidInvoice] } }
    const rejectedTotals = await fetch(`${origin}/api/workspace`, { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace: invalidWorkspace }) })
    assert.equal(rejectedTotals.status, 400)
    assert.match((await rejectedTotals.json()).error, /do not reconcile/)
    const overpaidWorkspace = { ...workspace, workspaceData: { ...workspace.workspaceData, Collections: [{ id: 'receipt-api-test', invoiceId: validInvoice.id, invoice: validInvoice.invoice, received: 1100 }] } }
    const rejectedReceipt = await fetch(`${origin}/api/workspace`, { method: 'PUT', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ workspace: overpaidWorkspace }) })
    assert.equal(rejectedReceipt.status, 400)
    assert.match((await rejectedReceipt.json()).error, /Receipts exceed/)

    const migratedResponse = await fetch(`${origin}/api/documents`, { headers: { Cookie: cookie } })
    const migratedDocuments = (await migratedResponse.json()).documents
    assert.equal(migratedDocuments.find((item) => item.id === 'legacy-private-storage-test').fileData, legacyDataUrl)
    const migratedStore = JSON.parse(await readFile(join(dataDirectory, 'documents.json'), 'utf8'))
    assert.equal(migratedStore.every((item) => !Object.hasOwn(item, 'fileData')), true)

    const text = 'PRIVATE FILE CONTENT FOR STORAGE TEST'
    const dataUrl = `data:text/plain;base64,${Buffer.from(text).toString('base64')}`
    const uploaded = await fetch(`${origin}/api/documents`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ document: { id: 'private-storage-test', title: 'Storage test', type: 'Invoice', fileName: 'test.txt', fileSize: Buffer.byteLength(text), mimeType: 'text/plain', fileData: dataUrl } }) })
    assert.equal(uploaded.status, 200, await uploaded.text())

    const store = JSON.parse(await readFile(join(dataDirectory, 'documents.json'), 'utf8'))
    const storedUpload = store.find((item) => item.id === 'private-storage-test')
    assert.equal(Object.hasOwn(storedUpload, 'fileData'), false)
    assert.equal(storedUpload.privateFile, true)
    const privateDirectory = join(dataDirectory, 'private-documents')
    const encryptedFile = createHash('sha256').update(storedUpload.privateFileKey).digest('hex') + '.enc'
    const encryptedBytes = await readFile(join(privateDirectory, encryptedFile))
    assert.equal(encryptedBytes.includes(Buffer.from(text)), false)

    const listed = await fetch(`${origin}/api/documents`, { headers: { Cookie: cookie } })
    const documents = (await listed.json()).documents
    assert.equal(documents[0].fileData, dataUrl)

    const backup = await fetch(`${origin}/api/backup`, { headers: { Cookie: cookie } })
    const backupPayload = (await backup.json()).backup
    const backupDocuments = backupPayload.documents
    assert.equal(backupDocuments[0].fileData, dataUrl)

    const restore = await fetch(`${origin}/api/backup/restore`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ backup: backupPayload }) })
    assert.equal(restore.status, 200, await restore.text())
    const restoredStore = JSON.parse(await readFile(join(dataDirectory, 'documents.json'), 'utf8'))
    const restoredUpload = restoredStore.find((item) => item.id === 'private-storage-test')
    const restoredFile = join(privateDirectory, createHash('sha256').update(restoredUpload.privateFileKey).digest('hex') + '.enc')
    await readFile(restoredFile)
    const restored = await fetch(`${origin}/api/documents`, { headers: { Cookie: cookie } })
    assert.equal((await restored.json()).documents.find((item) => item.id === 'private-storage-test').fileData, dataUrl)

    const deleted = await fetch(`${origin}/api/documents/private-storage-test`, { method: 'DELETE', headers: { Cookie: cookie } })
    assert.equal(deleted.status, 200)
    await assert.rejects(readFile(restoredFile), { code: 'ENOENT' })
  } finally {
    child.kill()
    await new Promise((resolveExit) => {
      if (child.exitCode !== null) return resolveExit()
      child.once('exit', resolveExit)
      setTimeout(resolveExit, 2_000).unref()
    })
    await rm(directory, { recursive: true, force: true })
  }
})
