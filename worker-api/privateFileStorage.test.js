import test from 'node:test'
import assert from 'node:assert/strict'
import { createDecipheriv, createHash, webcrypto } from 'node:crypto'
import { createPrivateDocumentRepository } from './privateFileStorage.js'

const config = {
  supabaseUrl: 'https://recruitos-test.supabase.co',
  serviceRoleKey: 'server-only-test-secret',
  tenantId: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
  encryptionKey: Buffer.alloc(32, 7).toString('base64'),
  cryptoImpl: webcrypto,
  randomUUID: () => 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
}

test('writes an encrypted RFS1 object under the configured tenant and returns safe metadata', async () => {
  let captured
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (url, init) => {
      captured = { url: new URL(url), init }
      return new Response(null, { status: 200 })
    },
  })
  const result = await repository.write('data:text/plain;base64,aGVsbG8=')
  assert.deepEqual(result, {
    privateFile: true,
    privateFileKey: config.randomUUID(),
    fileSize: 5,
    mimeType: 'text/plain',
  })
  assert.equal(captured.url.pathname.startsWith('/storage/v1/object/recruitos-private-documents/'), true)
  assert.equal(captured.url.pathname.includes(config.tenantId), true)
  assert.equal(captured.init.method, 'POST')
  assert.equal(captured.init.headers.Authorization, `Bearer ${config.serviceRoleKey}`)
  assert.equal(captured.init.headers['x-upsert'], 'false')
  const payload = new Uint8Array(captured.init.body)
  assert.deepEqual([...payload.subarray(0, 4)], [0x52, 0x46, 0x53, 0x31])
  assert.equal(payload.byteLength > 32, true)
  assert.equal(new TextDecoder().decode(payload).includes('hello'), false)
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(config.encryptionKey, 'base64'), payload.subarray(4, 16))
  decipher.setAuthTag(payload.subarray(16, 32))
  const plaintext = Buffer.concat([decipher.update(payload.subarray(32)), decipher.final()])
  assert.equal(plaintext.toString(), 'hello')
})

test('reads and decrypts an RFS1 object into a base64 data URL', async () => {
  let stored
  const writer = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (_url, init) => { stored = new Uint8Array(init.body); return new Response(null, { status: 200 }) },
  })
  await writer.write('data:text/plain;base64,aGVsbG8=')
  const reader = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response(stored, { status: 200 }),
  })
  assert.equal(await reader.read(config.randomUUID(), 'text/plain'), 'data:text/plain;base64,aGVsbG8=')
})

test('removes only the tenant-scoped object path', async () => {
  let captured
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async (url, init) => { captured = { url: new URL(url), init }; return new Response(null, { status: 200 }) },
  })
  await repository.remove(config.randomUUID())
  assert.equal(captured.init.method, 'DELETE')
  assert.equal(captured.url.pathname, '/storage/v1/object/recruitos-private-documents')
  const digest = createHash('sha256').update(config.randomUUID()).digest('hex');
  assert.deepEqual(JSON.parse(captured.init.body).prefixes, [`${config.tenantId}/${digest}.enc`])
})

test('rejects malformed data, invalid identifiers and invalid encryption keys', async () => {
  const repository = createPrivateDocumentRepository({ ...config, fetchImpl: async () => new Response(null, { status: 200 }) })
  await assert.rejects(repository.write('not-a-data-url'), /base64 data URL/)
  await assert.rejects(repository.read('../other-tenant'), /Invalid private document reference/)
  const invalidKeyRepository = createPrivateDocumentRepository({ ...config, encryptionKey: 'not-base64' });
  await assert.rejects(invalidKeyRepository.write('data:text/plain;base64,aGVsbG8='), /base64-encoded 32-byte key/)
})

test('does not leak service credentials or upstream response bodies', async () => {
  const repository = createPrivateDocumentRepository({
    ...config,
    fetchImpl: async () => new Response('secret upstream details', { status: 500 }),
  })
  await assert.rejects(repository.read(config.randomUUID()), (error) => {
    assert.match(error.message, /HTTP 500/)
    assert.equal(error.message.includes(config.serviceRoleKey), false)
    assert.equal(error.message.includes('secret upstream details'), false)
    return true
  })
})

test('the same private-file UUID remains isolated across tenant-bound repositories', async () => {
  const tenantA = config.tenantId
  const tenantB = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43'
  const fileId = config.randomUUID()
  const digest = createHash('sha256').update(fileId).digest('hex')
  const callsA = []
  const callsB = []
  let tenantBStored

  const createRepository = (tenantId, calls, onRequest = () => {}) => createPrivateDocumentRepository({
    ...config,
    tenantId,
    fetchImpl: async (url, init) => {
      const call = { url: new URL(url), init }
      calls.push(call)
      return onRequest(call) || new Response(null, { status: 200 })
    },
  })

  const repositoryA = createRepository(tenantA, callsA)
  const repositoryB = createRepository(tenantB, callsB, ({ init }) => {
    if (init.method === 'POST') {
      tenantBStored = new Uint8Array(init.body)
      return new Response(null, { status: 200 })
    }
    if (init.method === 'GET') return new Response(tenantBStored, { status: 200 })
    return new Response(null, { status: 200 })
  })

  await repositoryA.write('data:text/plain;base64,aGVsbG8=')
  await repositoryB.write('data:text/plain;base64,aGVsbG8=')
  assert.equal(await repositoryB.read(fileId, 'text/plain'), 'data:text/plain;base64,aGVsbG8=')
  await repositoryB.remove(fileId)

  const objectPrefix = '/storage/v1/object/recruitos-private-documents/'
  assert.equal(callsA.length, 1)
  assert.equal(callsA[0].url.pathname, `${objectPrefix}${tenantA}/${digest}.enc`)
  assert.equal(callsB[0].url.pathname, `${objectPrefix}${tenantB}/${digest}.enc`)
  assert.equal(callsB[1].url.pathname, `${objectPrefix}${tenantB}/${digest}.enc`)
  assert.equal(callsB[2].url.pathname, '/storage/v1/object/recruitos-private-documents')
  assert.notEqual(callsA[0].url.pathname, callsB[0].url.pathname)
  assert.deepEqual(JSON.parse(callsB[2].init.body).prefixes, [`${tenantB}/${digest}.enc`])
  assert.equal(JSON.stringify(callsB).includes(`${tenantA}/`), false)
})
